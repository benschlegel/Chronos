import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout, noticeMessage } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { cancelOwnedReminder, findReminderById, removeUserFromReminder, restoreReminder } from '../utils/databaseAcces';
import { notActiveText } from '../utils/reminders';

export async function cancelReminder(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const view = getCardView(interaction);

	// If user is the owner, cancel the reminder for everyone
	const canceled = await cancelOwnedReminder(reminderId, userId);
	if (canceled) {
		await updateLayout(interaction, renderReminderCard(canceled, view, userId));
		return;
	}

	// If user isn't the owner but does participate, only remove them from the reminder
	const updated = await removeUserFromReminder(reminderId, userId);
	if (updated) {
		const content = '✅ Successfully removed you from this reminder.';
		if (view === 'private') {
			await updateLayout(interaction, noticeMessage(content));
		} else {
			await updateLayout(interaction, renderReminderCard(updated, view, userId));
			await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
		}
		return;
	}

	const reminder = await findReminderById(reminderId);
	const content = !reminder || reminder.isComplete ? notActiveText : '❌ You don\'t participate in this reminder.';
	await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function undoCancel(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const restored = await restoreReminder(reminderId, userId);
	if (!restored) {
		await interaction.reply({ content: '❌ Only the creator can restore this reminder, as long as it isn\'t in the past.', flags: MessageFlags.Ephemeral });
		return;
	}
	await updateLayout(interaction, renderReminderCard(restored, getCardView(interaction), userId));
}
