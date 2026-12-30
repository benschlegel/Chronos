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
import { hasTooManyReminders, renderParseError, resolveTimezone, saveAndConfirm, tooManyText, withInput } from '../utils/reminders';
import { formatInTimezone, parseReminder } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

const optionTitle = 'reminder';
const optionMention = 'mention';
const optionDelivery = 'send-to';
const optionPrivate = 'private';
const optionUntilDone = 'until-done';

type Delivery = 'dm' | 'channel';

const MAX_CHOICE_LENGTH = 100;
const SUGGESTED_TIMES = ['in 30 minutes', 'in 3 hours', 'tomorrow at 9am', 'next monday at 9am', 'every weekday at 9am'];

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
		.addStringOption(option =>
			option
				.setName(optionDelivery)
				.setDescription('Where to send the reminder (default: direct message)')
				.addChoices(
					{ name: 'Direct message', value: 'dm' satisfies Delivery },
					{ name: 'This channel', value: 'channel' satisfies Delivery },
				)
				.setRequired(false))
		.addBooleanOption(option =>
			option
				.setName(optionPrivate)
				.setDescription('Hide the reminder from everyone else in this channel')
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
		const text = interaction.options.getString(optionTitle, true);
		const delivery = interaction.options.getString(optionDelivery) as Delivery | null ?? (mention ? 'channel' : 'dm');
		const external = isExternal(interaction);
		const sendInOriginalChannel = interaction.inGuild() && delivery === 'channel';
		const isPrivate = interaction.inGuild() && Boolean(interaction.options.getBoolean(optionPrivate));

		const { settings, isDefaultChannel, target } = await getTargetChannel(interaction, interaction.channelId);

		const fail = async (content: string) => {
			await interaction.reply({ content: withInput(content, text), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
		};

		if (external && (mention || delivery === 'channel')) {
			return fail('❌ I\'m not a member of this server or chat, so I can only remind you via DM here.');
		}
		if (mention && !sendInOriginalChannel) {
			return fail('❌ Mentions only work for reminders that are sent in a channel.');
		}
		if (isPrivate && sendInOriginalChannel) {
			return fail(`❌ Everyone could see this, so private reminders are always sent via DM. Leave out \`${ mention ? optionMention : optionDelivery }\` or \`${ optionPrivate }\`.`);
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
		const { reminder: parsed, error } = parseReminder(text, timezone);
		if (error !== undefined) {
			await interaction.reply({ ...renderParseError(error, text), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
			return;
		}
		if (await hasTooManyReminders(userId)) return fail(tooManyText);

		if (external && !await canReachViaDM(interaction.client, userId)) return fail(unreachableText);

		const reminder: CreateReminder = {
			_id: interaction.id,
			...target,
			guildId: external ? null : interaction.guildId,
			receiverIds: [userId],
			...parsed,
			sendInOriginalChannel,
			isComplete: false,
		};
		if (interaction.options.getBoolean(optionUntilDone)) reminder.untilDone = true;
		if (mention) reminder.mention = mention.value as string;

		if (external || isPrivate) {
			reminder.isPrivate = true;
			await saveAndConfirm(reminder, () => interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId, timezoneHint))));
		} else {
			await saveAndConfirm(reminder, () => interaction.reply(renderReminderCard(reminder, getCardView(interaction), userId, timezoneHint)));
		}
		await welcomeUser(userId, timezoneHint, welcome => interaction.followUp(asPrivate(welcome)));
	},
};

export default command;
