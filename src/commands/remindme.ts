import { AutocompleteInteraction, ChatInputCommandInteraction, CommandInteractionOption, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { asPrivate } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { welcomeUser } from '../components/welcome';
import { promNumRequests } from '../monitoring/prometheus';
import { SlashCommand } from '../types';
import { MAX_REMINDER_LENGTH } from '../utils/constants';
import { CreateReminder, GuildSettings } from '../utils/DBTypes';
import { canPostInChannel, truncate } from '../utils/functions';
import { canReachViaDM, canUserPostIn, getTargetChannel, isExternal, unreachableText } from '../utils/location';
import { logInfo } from '../utils/logHelpers';
import { formatRecurrence } from '../utils/recurrence';
import { getParseErrorText, resolveTimezone, saveAndConfirm } from '../utils/reminders';
import { formatInTimezone, parseReminder } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

// Name of options
const optionTitle = 'reminder';
const optionMention = 'mention';
const optionDelivery = 'deliver-in-dm';
const optionUntilDone = 'until-done';

// Discord limit for autocomplete names and values
const MAX_CHOICE_LENGTH = 100;
const SUGGESTED_TIMES = ['in 30 minutes', 'in 3 hours', 'tomorrow at 9am', 'next monday at 9am', 'every weekday at 9am'];

/**
 * Previews when a reminder is due while typing, or suggests times if there is none yet
 */
export function getReminderSuggestions(input: string, timezone: string, now = new Date()) {
	const text = input.trim();
	const candidates = text && parseReminder(text, timezone, now).reminder
		? [text]
		: SUGGESTED_TIMES.map(suggestion => `${ text || 'Take a break' } ${ suggestion }`);

	return candidates.filter(candidate => candidate.length <= MAX_CHOICE_LENGTH).flatMap(candidate => {
		const { reminder } = parseReminder(candidate, timezone, now);
		if (!reminder) return [];
		const repeats = reminder.recurrence ? ` (${ formatRecurrence(reminder.recurrence) })` : '';
		const date = formatInTimezone(reminder.reminderDate, timezone) + repeats;
		return [{ name: truncate(`${ date } → ${ reminder.reminderContent }`, MAX_CHOICE_LENGTH), value: candidate }];
	});
}

/**
 * Don't allow users to ping roles they couldn't ping themselves, unless the server allows it
 */
function canMentionRole(interaction: ChatInputCommandInteraction, role: NonNullable<CommandInteractionOption['role']>, settings?: GuildSettings) {
	const isEveryone = role.id === interaction.guildId;
	const hasMentionRole = interaction.inCachedGuild() && settings?.mentionRoleId && interaction.member.roles.cache.has(settings.mentionRoleId);
	if (hasMentionRole && !isEveryone) return true;
	if (settings?.roleMentions === 'nobody') return false;
	return (role.mentionable && !isEveryone) || Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.MentionEveryone));
}

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('remindme')
		.setDescription('Creates a new reminder.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addStringOption(option =>
			option
				.setName(optionTitle)
				.setDescription('What and when (e.g. "water plants tomorrow at 6pm" or "standup every weekday at 9:30")')
				.setMaxLength(MAX_REMINDER_LENGTH)
				.setAutocomplete(true)
				.setRequired(true))
		.addMentionableOption(option =>
			option
				.setName(optionMention)
				.setDescription('Also mention this user or role (reminder will be sent in this channel)')
				.setRequired(false))
		.addBooleanOption(option =>
			option
				.setName(optionDelivery)
				.setDescription('Send the reminder via DM (default) or in this channel')
				.setRequired(false))
		.addBooleanOption(option =>
			option
				.setName(optionUntilDone)
				.setDescription('Remind again every 10 minutes until you press "Done"')
				.setRequired(false)),

	async autocomplete(interaction: AutocompleteInteraction) {
		const { timezone } = await resolveTimezone(interaction.user.id);
		await interaction.respond(getReminderSuggestions(interaction.options.getFocused(), timezone));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		promNumRequests.inc({ remindme: 1 });
		logInfo(`command="/remindme" userId="${ userId }"`);

		const mention = interaction.options.get(optionMention);
		const deliverInDM = interaction.options.getBoolean(optionDelivery) ?? !mention;
		const external = isExternal(interaction);
		const sendInOriginalChannel = interaction.inGuild() && !deliverInDM;

		const { settings, isDefaultChannel, target } = await getTargetChannel(interaction, interaction.channelId);

		const fail = async (content: string) => {
			await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		};

		if (external && (mention || !deliverInDM)) {
			return fail('❌ I\'m not a member of this server or chat, so I can only remind you via DM here.');
		}
		if (mention && !sendInOriginalChannel) {
			return fail('❌ Mentions only work for reminders that are sent in a channel.');
		}
		if (mention?.role) {
			if (!canMentionRole(interaction, mention.role, settings)) {
				return fail('❌ You don\'t have permission to mention this role.');
			}
		}
		if (sendInOriginalChannel && !isDefaultChannel && !canPostInChannel(interaction)) {
			return fail('❌ I\'m not allowed to send messages in this channel. Use a DM reminder instead, or ask an admin to change my permissions.');
		}
		if (sendInOriginalChannel && !await canUserPostIn(interaction, target.channelId)) {
			return fail('❌ You\'re not allowed to send messages in this channel, so I can only remind you via DM here.');
		}

		const { timezone, timezoneHint } = await resolveTimezone(userId);
		const { reminder: parsed, error } = parseReminder(interaction.options.getString(optionTitle, true), timezone);
		if (error !== undefined) return fail(getParseErrorText(error));

		if (external && !await canReachViaDM(interaction.client, userId)) return fail(unreachableText);

		const reminder: CreateReminder = {
			_id: interaction.id,
			...target,
			// Nothing can be sent there if the bot isn't a member
			guildId: external ? null : interaction.guildId,
			receiverIds: [userId],
			...parsed,
			sendInOriginalChannel,
			isComplete: false,
		};
		if (interaction.options.getBoolean(optionUntilDone)) reminder.untilDone = true;
		if (mention) reminder.mention = mention.value as string;

		if (external) {
			// Others can't join, because the bot might not be able to send them a DM
			reminder.isPrivate = true;
			await saveAndConfirm(reminder, () => interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId, timezoneHint))));
		} else {
			await saveAndConfirm(reminder, () => interaction.reply(renderReminderCard(reminder, getCardView(interaction), userId, timezoneHint)));
		}
		await welcomeUser(userId, timezoneHint, welcome => interaction.followUp(asPrivate(welcome)));
	},
};

export default command;
