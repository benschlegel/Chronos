import { AutocompleteInteraction, ButtonInteraction, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder, StringSelectMenuInteraction, TimestampStyles, time } from 'discord.js';
import { buttonRow, moveRemindersButton, openListButton, settingsButton } from '../components/buttons';
import { asPrivate, createContainer, LayoutMessage, layoutMessage, textBlock, updateLayout } from '../components/layout';
import { SlashCommand } from '../types';
import { getUserSettings, moveReminders, updateUserSettings } from '../utils/databaseAcces';
import { truncate } from '../utils/functions';
import { logInfo } from '../utils/logHelpers';
import { findMovableReminders } from '../utils/moveReminders';
import { resolveTimezone } from '../utils/reminders';
import { getNextSummaryDate } from '../utils/summary';
import { formatClock } from '../utils/time';
import { findTimezone, searchTimezones } from '../utils/timezones';
import { userCommandContexts, userCommandInstalls } from './contexts';

const optionTimezone = 'timezone';
const MAX_LISTED = 5;

export const unknownTimezoneText = '❌ I don\'t know this place. Try a larger city close to you, your country, or an abbreviation like `EST`.';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('timezone')
		.setDescription('Show or change the timezone used for your reminders.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addStringOption(option =>
			option
				.setName(optionTimezone)
				.setDescription('Search for a city, country or abbreviation (e.g. "vienna" or "EST")')
				.setAutocomplete(true)
				.setRequired(false)),

	async autocomplete(interaction: AutocompleteInteraction) {
		const now = new Date();
		const { is12Hour } = await resolveTimezone(interaction.user.id);
		await interaction.respond(searchTimezones(interaction.options.getFocused())
			.map(timezone => ({ name: `${ timezone.replaceAll('_', ' ') } (${ formatClock(now, timezone, is12Hour) })`, value: timezone })));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		logInfo(`command="/timezone" userId="${ userId }"`);
		const reply = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

		const input = interaction.options.getString(optionTimezone);
		if (!input) {
			const { timezone, is12Hour } = await resolveTimezone(userId);
			await reply(`🌍 Your timezone is **${ timezone }**, where it's ${ formatClock(new Date(), timezone, is12Hour) }. Use \`/timezone\` with a city to change it.`);
			return;
		}

		const timezone = findTimezone(input);
		if (!timezone) {
			await reply(searchTimezones(input).length > 0 ? '🌍 There are several timezones like this, please pick one of the suggestions while typing.' : unknownTimezoneText);
			return;
		}

		await interaction.reply(asPrivate(await changeTimezone(userId, timezone)));
	},
};

export default command;

export async function changeTimezone(userId: string, timezone: string): Promise<LayoutMessage> {
	const summary = (await getUserSettings(userId))?.summary;
	await updateUserSettings(userId, {
		timezone,
		...(summary && { summary: { ...summary, nextAt: getNextSummaryDate(summary.hour, summary.minute, timezone) } }),
	});
	const { is12Hour } = await resolveTimezone(userId);
	const text = `✅ Your timezone is now **${ timezone }**, where it's ${ formatClock(new Date(), timezone, is12Hour) }.`;
	const movable = await findMovableReminders(userId, timezone);
	if (movable.length === 0) return layoutMessage(createContainer().addTextDisplayComponents(textBlock(`${ text } Existing reminders stay as they are.`)), [buttonRow(settingsButton())]);

	const [{ reminder, changes }] = movable;
	const example = `**${ truncate(reminder.reminderContent.replace(/\s+/g, ' '), 100) }** would change from ${ time(reminder.reminderDate, TimestampStyles.ShortDateTime) } to ${ time(changes.reminderDate, TimestampStyles.ShortDateTime) }`;
	return layoutMessage(createContainer().addTextDisplayComponents(textBlock([
		text,
		'Existing reminders stay as they are, unless you move them to the same clock time in your new timezone.',
		`-# ${ example }${ movable.length > 1 ? `, and ${ movable.length - 1 } more` : '' }`,
	].join('\n'))), [buttonRow(moveRemindersButton(movable.length), settingsButton())]);
}

export async function moveExistingReminders(interaction: ButtonInteraction) {
	const userId = interaction.user.id;
	const { timezone } = await resolveTimezone(userId);
	const moved = await moveReminders(userId, await findMovableReminders(userId, timezone));
	const lines = moved.slice(0, MAX_LISTED).map(({ reminderContent, reminderDate }) => `- ${ truncate(reminderContent.replace(/\s+/g, ' '), 100) } → ${ time(reminderDate, TimestampStyles.ShortDateTime) }`);
	if (moved.length > MAX_LISTED) lines.push(`- …and ${ moved.length - MAX_LISTED } more`);
	const title = moved.length === 0 ? '👍 There\'s nothing left to move.' : `✅ Moved to **${ timezone }**:`;
	await updateLayout(interaction, layoutMessage(createContainer().addTextDisplayComponents(textBlock([title, ...lines].join('\n'))), [buttonRow(openListButton())]));
}

export async function selectTimezone(interaction: StringSelectMenuInteraction) {
	await updateLayout(interaction, await changeTimezone(interaction.user.id, interaction.values[0]));
}
