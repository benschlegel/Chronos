import { ButtonInteraction, MessageFlags } from 'discord.js';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById } from '../utils/databaseAcces';
import { notActiveText } from '../utils/reminders';

export async function refreshReminder(interaction: ButtonInteraction, reminderId: string) {
	const reminder = await findReminderById(reminderId);
	if (!reminder || (reminder.isComplete && !reminder.isCanceled)) {
		await interaction.reply({ content: notActiveText, flags: MessageFlags.Ephemeral });
		return;
	}
	await interaction.update(renderReminderCard(reminder, getCardView(interaction), interaction.user.id));
}
