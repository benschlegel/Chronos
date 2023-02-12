import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, ModalActionRowComponentBuilder } from 'discord.js';
import { buttonRow1, buttonRow2 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { SlashCommand } from '../types';
import * as chrono from 'chrono-node';
import { createReminder } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { formattedDateTimeDifference, getReminderHeaderText } from '../functions';


// Name of options
const optionTitle = 'reminder';
const optionMention = 'mention';
const optionDelivery = 'deliver-in-dm';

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
				.setName(optionMention)
				.setDescription('Add additional mention for this reminder (works for users and roles)')
				.setRequired(false)),
	// .addBooleanOption(option =>
	// 	option
	// 		.setName(optionDelivery)
	// 		.setDescription('Where to send reminder (true: sends reminder in DM, false: in channel where command was executed)')
	// 		.setRequired(false)),

	async execute(interaction: any) {
		const reminder = interaction.options.get(optionTitle)?.value as string;
		const mention = interaction.options.get(optionMention)?.value;
		const commandUserId = interaction.user.id;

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

		const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
			.addFields(
				{ name: '⏳ Reminder:', value: reminderContent ?? 'no name provided' },
				{ name: '\u200B', value: '\u200B' },
				{ name:  'Date', value: '📅 ' + reminderDate.toLocaleString([], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute:'2-digit' }) },
				{ name: 'In', value: '🗓️ ' + formattedDateTimeDifference(reminderDate) },
			)
			.setTimestamp(new Date())
		;

		try {
			const message = await interaction.reply({
				content: getReminderHeaderText(commandUserId, false),
				embeds: [
					reminderEmbed,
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

			// Set optional mention if exists
			if (mention) {
				newReminder.mention = mention;
				newReminder.sendInOriginalChannel = true;
			}
			await createReminder(newReminder);
		} catch (err) {
			console.log(err);
		}
	},
};

export default command;
