import { ButtonInteraction, CacheType, EmbedBuilder } from 'discord.js';
import { OriginalReminderEmbed } from '../components/embeds';
import { formattedDateTimeDifference, formatDate } from '../utils/functions';
import { findReminderById } from '../utils/databaseAcces';
import { logDebug, logError } from '../utils/logHelpers';

export async function refreshReminder(interaction: ButtonInteraction<CacheType>) {
	if (!interaction.message.editable) {
		await interaction.reply({ content: '❌ Bot does not have permissions in this channel.', ephemeral: true });
		logDebug(`button="refreshReminder" error="Bot does not have permissions in this channel." channel="${ interaction.channelId }"`);
		return;
	}

	// Check if used in '/show', parse messageId from footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);

	let messageId = interaction.message?.id as string;
	let isOriginalMessage = true;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
		isOriginalMessage = false;
	}

	const reminder = await findReminderById(messageId);
	if (!reminder) {
		logError(`msg="no reminder found." state="refreshReminder" param="${ messageId }"`);
		return;
	}
	const date = reminder.reminderDate;


	const time = formattedDateTimeDifference(date);

	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⏳ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(date) },
			{ name: 'In', value: '🗓️ ' + time },
		)
		.setTimestamp(new Date());

	if (!isOriginalMessage) {
		reminderEmbed.setFooter({ text: messageId	 });
	}

	interaction.message.edit({ embeds: [reminderEmbed], allowedMentions: { parse: [] } });
	interaction.deferUpdate();
}
