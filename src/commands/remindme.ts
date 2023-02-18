import { SlashCommandBuilder, EmbedBuilder, ChatInputCommandInteraction } from 'discord.js';
import { buttonRow1, buttonRow1DMReminder, buttonRow2 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { componentParamType, SlashCommand } from '../types';
import * as chrono from 'chrono-node';
import { createReminder } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { formatDate, formattedDateTimeDifference, getReminderHeaderText, stringify, updateUserbase } from '../functions';
import { activeReminderAmountGauge, promNumRequests } from '../monitoring/prometheus';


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

	async execute(interaction: ChatInputCommandInteraction) {
		// prometheus logging
		promNumRequests.inc({ remindme: 1 });

		// Logging
		const reminder = interaction.options.get(optionTitle)?.value as string;
		const mention = interaction.options.get(optionMention)?.value as string;
		const commandUserId = interaction.user.id;
		console.log('level=trace command="/remindme" userId=' + commandUserId + ' username="' + interaction.user.username + '"');

		updateUserbase(commandUserId);

		const chronoResult = chrono.parse(reminder);

		if (chronoResult.length === 0) {
			//
			await interaction.reply({ content: 'There was an error while executing this command.\nCould not find valid date for reminder.', ephemeral: true });
			return;
		}

		const reminderDate = chronoResult[0].date();

		reminderDate.setSeconds(0);

		// Get date text (e.g. "in 2 hours" and remove it from original promt), then trim trailing/leading whitespace
		const dateText = chronoResult[0].text;
		const reminderContent = reminder.replace(dateText, '').trim();

		const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
			.addFields(
				{ name: '⏳ Reminder:', value: reminderContent ?? 'no name provided' },
				{ name: '\u200B', value: '\u200B' },
				{ name:  'Date', value: '📅 ' + formatDate(reminderDate) },
				{ name: 'In', value: '🗓️ ' + formattedDateTimeDifference(reminderDate) },
			)
			.setTimestamp(new Date())
		;

		// Check for permissions
		const isDMBased = interaction.channel?.isDMBased();
		const components: componentParamType = [];

		// Use different buttons in dm/channel
		if (isDMBased) {
			components.push(buttonRow1DMReminder, buttonRow2);
		} else {
			components.push(buttonRow1, buttonRow2);
		}

		interaction.reply({
			content: getReminderHeaderText(commandUserId, false),
			embeds: [
				reminderEmbed,
			],
			components: components,
			fetchReply: true,
			allowedMentions: { parse: [] },
		}).catch((err) => {
			console.log('level=error msg="couldn\'t send command reply." state="remindme" dmBased="' + isDMBased + '" error="' + stringify(err) + '"');
		}).then(message => {
			if (!message) {
				return;
			}

			// Update prometheus (-1, one reminder got sent)
			activeReminderAmountGauge.inc(1);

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

			console.log('level=info msg="creating new reminder" dateText="' + dateText + '" data="' + JSON.stringify(newReminder).replaceAll('"', '\'') + '" user="' + interaction.user.username + '"');
			createReminder(newReminder);
		});
	},
};

export default command;
