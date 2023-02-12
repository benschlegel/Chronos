import { APIEmbedField, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { getAllUserReminders } from '../utils/databaseAcces';
import { buttonRow1, buttonRow2 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { SlashCommand } from '../types';
import { getEmojiFromIndex } from '../functions';


// Name of options
const commandTitle = 'list-reminders';

const command : SlashCommand = {
	command: new SlashCommandBuilder()
		.setName(commandTitle)
		.setDescription('Lists all of your reminders.'),

	async execute(interaction: any) {
		//
		try {
			const commandUserId = interaction.user.id;
			// Get all reminders
			const reminders = await getAllUserReminders(commandUserId);

			console.log('all reminders: ', reminders);

			// Reply to command
			const text = 'These are all your active reminders:';

			// Generate all fields
			const fields: APIEmbedField[] = [
				{ name: '📚 Reminders:', value: 'Your active reminders' },
				{ name: '\u200B', value: '\u200B' },
			];

			// Add reminder entries
			for (let i = 0; i < reminders.length; i++) {
				const value = '`' + reminders[i].reminderContent + '`\n' + '*' + reminders[i].reminderDate.toLocaleString([], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute:'2-digit' }) + '*';
				fields.push({ name: getEmojiFromIndex(i) + ' Reminder', value: value });
				fields.push({ name: '\u200B', value: '\u200B' });
			}

			// Generate embed
			const listEmbed = EmbedBuilder.from(OriginalReminderEmbed)
				.addFields(fields)
				.setTimestamp(new Date())
				.setFooter({ text: 'Page 1/1' })
		;

			const message = await interaction.reply({
				content: text,
				embeds: [
					listEmbed,
				],
				fetchReply: true,
			});
		} catch (err) {
			console.log(err);
		}
	},
};

export default command;
