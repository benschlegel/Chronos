import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, toggleUntilDone } from '../utils/databaseAcces';
import { notActiveText } from '../utils/reminders';

export async function changeUntilDone(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const updated = await toggleUntilDone(reminderId, userId);
	if (!updated) {
		const reminder = await findReminderById(reminderId);
		const content = !reminder || reminder.isComplete ? notActiveText : '❌ Only the creator can change this.';
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		return;
	}
	await updateLayout(interaction, renderReminderCard(updated, getCardView(interaction), userId, undefined, true));
}
