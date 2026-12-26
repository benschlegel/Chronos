import { AutocompleteInteraction, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { asPrivate } from '../components/layout';
import { renderReminderCard } from '../components/reminderCard';
import { promNumRequests, updateUserbase } from '../monitoring/prometheus';
import { SlashCommand } from '../types';
import { getAllUserReminders } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { truncate } from '../utils/functions';
import { logInfo } from '../utils/logHelpers';
import { resolveTimezone } from '../utils/reminders';
import { formatInTimezone } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

const optionReminder = 'reminder';

/**
 * Finds reminders by text, date or their number in the list
 */
function searchReminders(reminders: CreateReminder[], query: string, timezone: string) {
	const text = query.trim().toLowerCase();
	return reminders
		.map((reminder, i) => ({
			name: truncate(`${ i + 1 }. ${ formatInTimezone(reminder.reminderDate, timezone) } → ${ reminder.reminderContent }`, 100),
			// The position in the list would change if another reminder is sent in the meantime
			value: reminder._id,
			reminder,
		}))
		.filter(({ name, reminder }) => `${ name } ${ reminder.reminderContent }`.toLowerCase().includes(text));
}

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('show-reminder')
		.setDescription('Show, edit or cancel one of your reminders (only visible to you).')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addStringOption(option =>
			option
				.setName(optionReminder)
				.setDescription('Pick a reminder, or type to search')
				.setAutocomplete(true)
				.setRequired(true)),

	async autocomplete(interaction: AutocompleteInteraction) {
		const [{ timezone }, reminders] = await Promise.all([resolveTimezone(interaction.user.id), getAllUserReminders(interaction.user.id)]);
		const matches = searchReminders(reminders, interaction.options.getFocused(), timezone);
		await interaction.respond(matches.slice(0, 25).map(({ name, value }) => ({ name, value })));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		promNumRequests.inc({ showReminders: 1 });
		updateUserbase(userId);
		logInfo(`command="/show-reminder" userId="${ userId }"`);

		const input = interaction.options.getString(optionReminder, true).trim();
		const [{ timezone }, reminders] = await Promise.all([resolveTimezone(userId), getAllUserReminders(userId)]);
		// Users can also send a number or text without picking a suggestion
		const reminder = reminders.find(({ _id }) => _id === input)
			?? (/^\d+$/.test(input) ? reminders[Number(input) - 1] : searchReminders(reminders, input, timezone)[0]?.reminder);
		if (!reminder) {
			await interaction.reply({ content: '❌ Couldn\'t find this reminder, use `/list-reminders` to see all of them.', flags: MessageFlags.Ephemeral });
			return;
		}

		await interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId)));
	},
};

export default command;
