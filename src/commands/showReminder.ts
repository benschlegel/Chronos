import { AutocompleteInteraction, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { renderReminderCard } from '../components/reminderCard';
import { promNumRequests, updateUserbase } from '../monitoring/prometheus';
import { SlashCommand } from '../types';
import { getAllUserReminders } from '../utils/databaseAcces';
import { truncate } from '../utils/functions';
import { logInfo } from '../utils/logHelpers';
import { resolveTimezone } from '../utils/reminders';
import { formatInTimezone } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

// Name of options
const optionIndexTitle = 'index';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('show-reminder')
		.setDescription('Show, edit or cancel one of your reminders (only visible to you).')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addIntegerOption(option =>
			option
				.setName(optionIndexTitle)
				.setDescription('Pick a reminder, or type to search')
				.setMinValue(1)
				.setAutocomplete(true)
				.setRequired(true)),

	async autocomplete(interaction: AutocompleteInteraction) {
		const query = interaction.options.getFocused().toLowerCase();
		const { timezone } = await resolveTimezone(interaction.user.id);
		const reminders = await getAllUserReminders(interaction.user.id);

		const choices = reminders
			.map((reminder, i) => ({
				name: truncate(`${ i + 1 }. ${ formatInTimezone(reminder.reminderDate, timezone) } → ${ reminder.reminderContent }`, 100),
				value: i + 1,
			}))
			.filter(choice => choice.name.toLowerCase().includes(query))
			.slice(0, 25);
		await interaction.respond(choices);
	},

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		promNumRequests.inc({ showReminders: 1 });
		updateUserbase(userId);

		const index = interaction.options.getInteger(optionIndexTitle, true);
		logInfo(`command="/show-reminder" param="${ index }" userId="${ userId }"`);

		// User facing indizes start at 1, substract one to get array index
		const reminder = (await getAllUserReminders(userId))[index - 1];
		if (!reminder) {
			await interaction.reply({ content: '❌ Couldn\'t find a reminder with this index, use `/list-reminders` to see all of them.', flags: MessageFlags.Ephemeral });
			return;
		}

		await interaction.reply({ ...renderReminderCard(reminder, 'private', userId), flags: MessageFlags.Ephemeral });
	},
};

export default command;
