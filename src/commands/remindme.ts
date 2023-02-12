import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, ModalActionRowComponentBuilder } from 'discord.js';
import { buttonRow1, buttonRow2 } from '../components/buttons';
import { OriginalPollEmbed } from '../components/embeds';
import { SlashCommand } from '../types';
import * as chrono from 'chrono-node';
import { createReminder } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { getReminderHeaderText } from '../functions';


// Name of options
const optionTitle = 'reminder';

/*
.addStringOption(option =>
			option
				.setName('time')
				.setDescription('When to remind you about (e.g. "in 2 hours", "on friday", etc)')
				.setRequired(true))
*/

const command : SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('remindme')
		.setDescription('Creates a new reminder.')
		.addStringOption(option =>
			option
				.setName(optionTitle)
				.setDescription('What the reminder is about and when (e.g: "An appointment in 2 weeks from now")')
				.setRequired(true))
		.addMentionableOption(option =>
			option
				.setName('mention')
				.setDescription('Testing mention')
				.setRequired(false)),
	async execute(interaction: any) {
		const reminder = interaction.options.get(optionTitle)?.value as string;
		const commandUserId = interaction.user.id;
		const channelId = interaction.channelId;
		console.log('User timezone: ' + new Date(interaction.createdTimestamp));
		console.log('channelId: ' + channelId);

		const chronoResult = chrono.parse(reminder);

		if (chronoResult.length === 0) {
			//
			await interaction.reply({ content: 'There was an error while executing this command.\nCould not find valid date for reminder.', ephemeral: true });
			return;
		}

		const reminderDate = chronoResult[0].date();

		// TODO: maybe use different rounding method in the future
		reminderDate.setSeconds(0);

		// Get date text (e.g. "in 2 hours" and remove it from original promt), then trim trailing/leading whitespace
		const dateText = chronoResult[0].text;
		const reminderContent = reminder.replace(dateText, '').trim();

		console.log('Reminder: ', chronoResult);

		const choiceEmbed = EmbedBuilder.from(OriginalPollEmbed)
			.addFields(
				{ name: '🛎️ Reminder:', value: reminderContent ?? 'no name provided' },
				{ name: '\u200B', value: '\u200B' },
				{ name:  'On', value: '📅 ' + reminderDate.toLocaleString() })
			.setTimestamp(new Date())
		;

		const message = await interaction.reply({
			content: getReminderHeaderText(commandUserId, false),
			embeds: [
				choiceEmbed,
			],
			components: [buttonRow1, buttonRow2],
			fetchReply: true,
		});

		const newReminder: CreateReminder = {
			_id: message.id,
			channelId: message.channelId,
			receiverIds: [commandUserId],
			reminderContent: reminderContent,
			reminderDate: reminderDate,
			sendInOriginalChannel: false,
			isComplete: false,
		};
		await createReminder(newReminder);
	},
};

export default command;
