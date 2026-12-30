import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { renderHelp } from '../components/help';
import { asPrivate } from '../components/layout';
import { SlashCommand } from '../types';
import { logInfo } from '../utils/logHelpers';
import { userCommandContexts, userCommandInstalls } from './contexts';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('help')
		.setDescription('A quick overview of everything I can do, with a link to the wiki.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls),

	async execute(interaction: ChatInputCommandInteraction) {
		logInfo(`command="/help" userId="${ interaction.user.id }"`);
		await interaction.reply(asPrivate(renderHelp(interaction.client)));
	},
};

export default command;
