import { SlashCommandBuilder, EmbedBuilder, ChatInputCommandInteraction } from 'discord.js';
import { buttonRow1, buttonRow1DMReminder, buttonRow2 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { componentParamType, SlashCommand } from '../types';
import * as chrono from 'chrono-node';
import { createReminder } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { createReminderFromMessage, formatDate, formattedDateTimeDifference, getReminderHeaderText, interactionToRemindmeButtons, stringify, stringToReminder, stringToReminderEmbed, updateUserbase } from '../functions';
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

		// Generate reminder embed
		const tempReminder = await stringToReminder(reminder, interaction);
		if (!tempReminder) return;
		if (!interaction.channel) return;

		const reminderEmbed = stringToReminderEmbed(tempReminder);
		const components = interactionToRemindmeButtons(interaction.channel?.isDMBased());

		interaction.reply({
			content: getReminderHeaderText(commandUserId, false),
			embeds: [
				reminderEmbed,
			],
			components: components,
			fetchReply: true,
			allowedMentions: { parse: [] },
		}).catch((err) => {
			console.log('level=error msg="couldn\'t send command reply." state="remindme" dmBased="' + interaction.channel?.isDMBased() + '" error="' + stringify(err) + '"');
		}).then(message => {
			if (!message) {
				return;
			}

			// Create reminder
			createReminderFromMessage(message, tempReminder, commandUserId, mention);
		});
	},
};

export default command;
