import { SlashCommandBuilder, ChatInputCommandInteraction } from 'discord.js';
import { SlashCommand } from '../types';
import { createReminderFromMessage, getReminderHeaderText, interactionToRemindmeButtons, stringify, stringToReminder, stringToReminderEmbed, updateUserbase } from '../utils/functions';
import { promNumRequests } from '../monitoring/prometheus';
import { logError, logInfo } from '../utils/logHelpers';
import chalk from 'chalk';


// Name of options
const optionTitle = 'reminder';
const optionMention = 'mention';
// TODO: implement
// const optionDelivery = 'deliver-in-dm';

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
		logInfo(`${chalk.bgBlue('command')}="${chalk.blue('/remindme')}" userId="${ commandUserId }"`);

		updateUserbase(commandUserId);

		// Generate reminder embed
		const parsedReminder = await stringToReminder(reminder, interaction);
		if (!parsedReminder) return;
		if (!interaction.channel) return;

		const reminderEmbed = stringToReminderEmbed(parsedReminder);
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
			logError(`msg="couldn't send command reply." state="remindme" dmBased="${ interaction.channel?.isDMBased() }" error="${ stringify(err) }"`);
		}).then(message => {
			if (!message) {
				return;
			}

			// Create reminder
			createReminderFromMessage(message, parsedReminder, commandUserId, mention);
		});
	},
};

export default command;
