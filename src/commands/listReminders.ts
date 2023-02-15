import { APIEmbedField, ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { allUserRemindersMax, getAllUserReminders, getallUserRemindersPage } from '../utils/databaseAcces';
import { OriginalReminderEmbed } from '../components/embeds';
import { SlashCommand } from '../types';
import { formatDate, getEmojiFromIndex, stringify } from '../functions';
import { listButtonRow2 } from '../components/buttons';


// Name of options
const commandTitle = 'list-reminders';

const command : SlashCommand = {
	command: new SlashCommandBuilder()
		.setName(commandTitle)
		.setDescription('Lists all of your reminders.'),

	async execute(interaction: ChatInputCommandInteraction) {
		//
		try {
			const commandUserId = interaction.user.id;

			console.log('level=trace command="/listReminders" userId=' + commandUserId + ' username="' + interaction.user.username + '"');
			// Get all reminders
			const reminders = await getallUserRemindersPage(1, commandUserId);

			// Generate response
			const text = 'These are all your active reminders:';

			// Generate all fields
			const fields: APIEmbedField[] = [
				{ name: '📚 Reminders:', value: 'Your active reminders:' },
				{ name: '\u200B', value: '\u200B' },
			];

			if (reminders.length === 0) {
				fields.push({ name: 'Info', value: 'use `/remindme` to start new reminders.' });
			} else {
				// Add reminder entries
				for (let i = 0; i < reminders.length; i++) {
					const value = '`' + reminders[i].reminderContent + '`\n' + '*' + formatDate(reminders[i].reminderDate) + '*';
					fields.push({ name: getEmojiFromIndex(i) + ' Reminder', value: value });
				}
			}

			let footerText = 'Page 1/';
			const maxReminderPages = await allUserRemindersMax(commandUserId);
			footerText += maxReminderPages;

			// Generate embed
			const listEmbed = EmbedBuilder.from(OriginalReminderEmbed)
				.addFields(fields)
				.setTimestamp(new Date());

			if (maxReminderPages > 0) {
				listEmbed.setFooter({ text: footerText });
			}

			// Send final reply
			await interaction.reply({
				content: text,
				embeds: [
					listEmbed,
				],
				components: [listButtonRow2],
				fetchReply: true,
			});
		} catch (err) {
			console.log('level=error command="/listReminders" error="' + stringify(err) + '"');
		}
	},
};

export default command;
