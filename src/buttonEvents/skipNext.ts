import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, skipOccurrence } from '../utils/databaseAcces';
import { getNextOccurrence } from '../utils/recurrence';
import { notActiveText } from '../utils/reminders';

/**
 * Skips the next time a recurring reminder is due
 * @param date the date that was displayed to the user
 */
export async function skipNext(interaction: ButtonInteraction, reminderId: string, date: string) {
	const userId = interaction.user.id;
	const fail = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};
	const reminder = await findReminderById(reminderId);
	if (!reminder?.recurrence || reminder.isComplete) return fail(notActiveText);
	if (reminder.receiverIds[0] !== userId) return fail('❌ Only the creator can skip this reminder.');

	const next = getNextOccurrence(reminder.recurrence, new Date(Math.max(reminder.reminderDate.getTime(), Date.now())));
	if (!next) return fail('🏁 This is the last time, so there\'s nothing left afterwards. Cancel the reminder instead.');

	const updated = reminder.reminderDate.getTime() === Number(date) ? await skipOccurrence(reminder, userId, next) : null;
	const current = updated ?? await findReminderById(reminderId);
	if (!current) return fail(notActiveText);
	await updateLayout(interaction, renderReminderCard(current, getCardView(interaction), userId));
	if (!updated) {
		await interaction.followUp({ content: '🔄 This message was outdated, so nothing was skipped. The date is up to date now.', flags: MessageFlags.Ephemeral });
	}
}
