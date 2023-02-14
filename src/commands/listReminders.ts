import { APIEmbedField, ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { allUserRemindersMax, getAllUserReminders } from '../utils/databaseAcces';
import { buttonRow1, buttonRow2 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { SlashCommand } from '../types';
import { formatDate, getEmojiFromIndex, stringify } from '../functions';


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
			const reminders = await getAllUserReminders(commandUserId);

			// Reply to command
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
					fields.push({ name: '\u200B', value: '\u200B' });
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


			const message = await interaction.reply({
				content: text,
				embeds: [
					listEmbed,
				],
				fetchReply: true,
			});
		} catch (err) {
			console.log('level=error command="/listReminders" error="' + stringify(err) + '"');
		}
	},
};

export default command;
