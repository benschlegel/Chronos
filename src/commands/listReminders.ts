import { ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { renderReminderList } from '../components/reminderList';
import { promNumRequests, updateUserbase } from '../monitoring/prometheus';
import { SlashCommand } from '../types';
import { logInfo } from '../utils/logHelpers';
import { userCommandContexts, userCommandInstalls } from './contexts';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('list-reminders')
		.setDescription('Lists all of your reminders (only visible to you).')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls),

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		promNumRequests.inc({ listReminders: 1 });
		updateUserbase(userId);
		logInfo(`command="/list-reminders" userId="${ userId }"`);

		await interaction.reply({ ...await renderReminderList(userId, 1), flags: MessageFlags.Ephemeral });
	},
};

export default command;
