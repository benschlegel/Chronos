import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { asPrivate } from '../components/layout';
import { renderReminderList } from '../components/reminderList';
import { promNumRequests, updateUserbase } from '../monitoring/prometheus';
import { SlashCommand } from '../types';
import { ListFilter } from '../utils/DBTypes';
import { logInfo } from '../utils/logHelpers';
import { userCommandContexts, userCommandInstalls } from './contexts';

const optionShow = 'show';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('list-reminders')
		.setDescription('Lists all of your reminders (only visible to you).')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addStringOption(option =>
			option
				.setName(optionShow)
				.setDescription('Which reminders to include (default: all of them)')
				.addChoices(
					{ name: 'Only direct messages, without reminders in servers', value: 'dm' satisfies ListFilter },
					{ name: 'Only reminders in server channels', value: 'channel' satisfies ListFilter },
				)
				.setRequired(false)),

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		promNumRequests.inc({ listReminders: 1 });
		updateUserbase(userId);
		logInfo(`command="/list-reminders" userId="${ userId }"`);

		await interaction.reply(asPrivate(await renderReminderList(userId, 1, (interaction.options.getString(optionShow) ?? undefined) as ListFilter | undefined)));
	},
};

export default command;
