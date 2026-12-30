import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout, noticeMessage } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { cancelOwnedReminder, findReminderById, removeUserFromReminder, restoreReminder } from '../utils/databaseAcces';
import { hasTooManyReminders, notActiveText, tooManyText } from '../utils/reminders';
import { offerModeration } from './moderateReminder';

export async function cancelReminder(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const view = getCardView(interaction);

	const canceled = await cancelOwnedReminder(reminderId, userId);
	if (canceled) {
		await updateLayout(interaction, renderReminderCard(canceled, view, userId));
		return;
	}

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
	if (reminder && !reminder.isComplete && await offerModeration(interaction, reminder, view === 'public' ? interaction.message.id : undefined)) return;
	const content = !reminder || reminder.isComplete ? notActiveText : '❌ You don\'t participate in this reminder.';
	await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function undoCancel(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	if (await hasTooManyReminders(userId)) {
		await interaction.reply({ content: tooManyText, flags: MessageFlags.Ephemeral });
		return;
	}
	const restored = await restoreReminder(reminderId, userId);
	if (!restored) {
		await interaction.reply({ content: '❌ Only the creator can restore this reminder, as long as it isn\'t in the past and wasn\'t canceled by a moderator.', flags: MessageFlags.Ephemeral });
		return;
	}
	await updateLayout(interaction, renderReminderCard(restored, getCardView(interaction), userId));
}
