import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById } from '../utils/databaseAcces';
import { notActiveText } from '../utils/reminders';

export async function toggleCardOptions(interaction: ButtonInteraction, reminderId: string, action: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete) {
		await interaction.reply({ content: notActiveText, flags: MessageFlags.Ephemeral });
		return;
	}
	if (reminder.receiverIds[0] !== userId) {
		await interaction.reply({ content: '❌ Only the creator can change this reminder.', flags: MessageFlags.Ephemeral });
		return;
	}
	await updateLayout(interaction, renderReminderCard(reminder, getCardView(interaction), userId, undefined, action === 'show'));
}
