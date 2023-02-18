import { APIEmbedField, ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { allUserRemindersMax, getAllUserReminders, getallUserRemindersPage } from '../utils/databaseAcces';
import { OriginalReminderEmbed } from '../components/embeds';
import { componentParamType, SlashCommand } from '../types';
import { formatDate, getEmojiFromIndex, getReminderListFooterText, remindersToEmbedFields, stringify, updateUserbase } from '../functions';
import { listButtonRow2, listButtonRow2DisableNext, listButtonRow2DisablePrev, listButtonRow2DisablePrevNext } from '../components/buttons';
import { promNumRequests } from '../monitoring/prometheus';


// Name of options
const commandTitle = 'list-reminders';

const command : SlashCommand = {
	command: new SlashCommandBuilder()
		.setName(commandTitle)
		.setDescription('Lists all of your reminders.'),

	async execute(interaction: ChatInputCommandInteraction) {
		try {
			// prometheus logging
			const commandUserId = interaction.user.id;
			promNumRequests.inc({ listReminders: 1 });
			updateUserbase(commandUserId);

			console.log('level=trace command="/listReminders" userId=' + commandUserId + ' username="' + interaction.user.username + '"');
			// Get all reminders
			const reminders = await getallUserRemindersPage(1, commandUserId);

			// Generate response
			const text = 'These are all your active reminders:';
			const fields = remindersToEmbedFields(reminders, 1);

			const maxReminderPages = await allUserRemindersMax(commandUserId);
			const footerText = await getReminderListFooterText(commandUserId, 1, maxReminderPages);

			// Generate embed
			const listEmbed = EmbedBuilder.from(OriginalReminderEmbed)
				.addFields(fields)
				.setTimestamp(new Date());

			if (maxReminderPages > 0) {
				listEmbed.setFooter({ text: footerText });
			}

			// Add correct button row
			// TODO: only add refresh button if empty
			const components: componentParamType = [];
			if (maxReminderPages === 1) {
				components.push(listButtonRow2DisablePrevNext);
			} else if (maxReminderPages !== 0) {
				components.push(listButtonRow2DisablePrev);
			}

			// Send final reply
			await interaction.reply({
				content: text,
				embeds: [
					listEmbed,
				],
				components: components,
				fetchReply: true,
			}).catch(err => {
				console.log('level=error command="/listReminders" error="' + stringify(err) + '"');
			});
		} catch (err) {
			console.log('level=error command="/listReminders" error="' + stringify(err) + '"');
		}
	},
};

export default command;
