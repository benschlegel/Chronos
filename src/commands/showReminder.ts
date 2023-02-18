import { ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { getAllUserReminders } from '../utils/databaseAcces';
import { buttonRow1, buttonRow1DMShow, buttonRow2 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { componentParamType, SlashCommand } from '../types';
import { formatDate, formattedDateTimeDifference, getReminderHeaderText, stringify, updateUserbase } from '../functions';
import { promNumRequests } from '../monitoring/prometheus';


// Name of options
const commandTitle = 'show-reminder';
const optionIndexTitle = 'index';

const command : SlashCommand = {
	command: new SlashCommandBuilder()
		.setName(commandTitle)
		.setDescription('Show a specific reminder by index (e.g. `show-reminder 3`, find index via `/list-reminders`).')
		.addIntegerOption(option =>
			option
				.setName(optionIndexTitle)
				.setDescription('What reminder to show (e.g. "3")')
				.setMinValue(1)
				.setRequired(true)),

	async execute(interaction: ChatInputCommandInteraction) {
		//
		try {
			// prometheus logging
			const commandUserId = interaction.user.id;
			promNumRequests.inc({ showReminders: 1 });
			updateUserbase(commandUserId);


			// User facing indizes start at 1, substract one to get array index
			const index = (interaction.options.get(optionIndexTitle)?.value as number) - 1;
			console.log('level=trace command="/showReminders" param="' + index + '" userId=' + commandUserId + ' username="' + interaction.user.username + '"');

			// Get all reminders
			const reminders = await getAllUserReminders(commandUserId);
			if (index > reminders.length - 1) {
				await interaction.reply({ content: ':x: Couldn\'t find a reminder with this index', ephemeral: true });
				return;
			}

			const selectedReminder = reminders[index];

			const isDMBased = interaction.channel?.isDMBased();
			const components: componentParamType = [];
			// Use different buttons in dm/channel
			if (isDMBased) {
				components.push(buttonRow1DMShow, buttonRow2);
			} else {
				components.push(buttonRow1, buttonRow2);
			}

			const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
				.addFields(
					{ name: '⏳ Reminder:', value: selectedReminder.reminderContent ?? 'no name provided' },
					{ name: '\u200B', value: '\u200B' },
					{ name:  'Date', value: '📅 ' + formatDate(selectedReminder.reminderDate) },
					{ name: 'In', value: '🗓️ ' + formattedDateTimeDifference(selectedReminder.reminderDate) },
				)
				.setTimestamp(new Date())
				.setFooter({ text: selectedReminder._id })
		;

			const message = await interaction.reply({
				content: getReminderHeaderText(selectedReminder.receiverIds[0], selectedReminder.sendInOriginalChannel),
				embeds: [
					reminderEmbed,
				],
				components: components,
				fetchReply: true,
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			console.log('level=error command="/showReminder" msg="' + stringify(err) + '"');
		}
	},
};

export default command;
