import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, ModalActionRowComponentBuilder } from 'discord.js';
import { CreateChoice } from 'src/utils/DBTypes';
import { choiceRow1, choiceRow2 } from '../components/buttons';
import { OriginalPollEmbed } from '../components/embeds';
import { SlashCommand } from '../types';
import { createChoice } from '../utils/databaseAcces';


// Name of options
const optionTitle = 'title';

const command : SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('remindme')
		.setDescription('Creates a new reminder.')
		.addStringOption(option =>
			option
				.setName(optionTitle)
				.setDescription('Title of the reminder (e.g: "Drink a glass of water")')
				.setRequired(true))
		.addStringOption(option =>
			option
				.setName('time')
				.setDescription('When to remind you about (e.g. "in 2 hours", "on friday", etc)')
				.setRequired(true))
		.addMentionableOption(option =>
			option
				.setName('mention')
				.setDescription('Testing mention')
				.setRequired(false)),
	async execute(interaction: any) {
		// Show the modal to the user
		// interaction.showModal(modal);
		const title = interaction.options.get(optionTitle)?.value as string;

		const choiceEmbed = EmbedBuilder.from(OriginalPollEmbed)
			.addFields(
				{ name: '🛎️ Reminder:', value: title ?? 'no name provided' },
				{ name: '\u200B', value: '\u200B' },
				{ name:  'Choices', value: '⚡ *(add options to get started)*' })
			.setTimestamp(new Date())
		;

		const message = await interaction.reply({
			embeds: [
				choiceEmbed,
			],
			components: [choiceRow1, choiceRow2],
			fetchReply: true,
		});
		const choice: CreateChoice = { _id: message.id, choiceTitle: title };
		await createChoice(choice);
	},
};

export default command;
