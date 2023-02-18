import { ButtonInteraction, CacheType, EmbedBuilder } from 'discord.js';
import { activeReminderAmountGauge } from '../monitoring/prometheus';
import { OriginalReminderEmbed } from '../components/embeds';
import { formatDate, updateUserbase } from '../functions';
import { isUserReminderOwner, isUserReminderParticipant, removeUserFromReminder, setRemindersDone, findReminderById } from '../utils/databaseAcces';

export async function cancelReminder(interaction: ButtonInteraction<CacheType>) {
	if (!interaction.message.editable) {
		await interaction.reply({ content: '❌ Bot does not have permissions in this channel.', ephemeral: true });
		return;
	}

	// Check if used in '/show', parse messageId from footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);

	let messageId = interaction.message?.id as string;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
	}
	const userId = interaction.user.id;
	// Prometheus logging
	updateUserbase(userId);

	// Check permissions
	const isOwner = await isUserReminderOwner(messageId, userId);
	if (!isOwner) {
		// If user isnt the owner and also doesnt participate, return error message
		const isParticipant = await isUserReminderParticipant(messageId, userId);
		if (!isParticipant) {
			interaction.reply({ content: ':x: You do not participate, did not remove you.', ephemeral: true });
			return;
		} else {
			// If user isn't owner but does participate, remove user from reminder
			await removeUserFromReminder(messageId, userId);
			interaction.reply({ content: ':white_check_mark: Successfully removed you from this reminder.', ephemeral: true });
			return;
		}
	}

	// If user is the owner, delete reminder
	// Clear to db
	// TODO: update and get in same db call

	const reminder = await findReminderById(messageId);
	if (!reminder) {
		console.log('level=error msg="no reminder found." state="cancelReminder" param="' + messageId + '"');
		return;
	}

	// TODO: fix
	await setRemindersDone([messageId]);
	// If successfully edited, update prometheus (-1, one reminder got canceled)
	activeReminderAmountGauge.dec(1);
	const date = reminder.reminderDate;

	// Edit embed
	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⏳ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(date) },
			{ name: '\u200B', value: '\u200B' },
			{ name: 'Canceled', value: '❌ This reminder has been canceled' },

		)
		.setTimestamp(new Date());

	interaction.message.edit({ embeds: [reminderEmbed], components: [], allowedMentions: { users: [] } }).catch(() => {
		console.log('level=error msg="couldn\'t use button (missing permissions)" state="cancelReminder"');
	});
	interaction.deferUpdate();
}
