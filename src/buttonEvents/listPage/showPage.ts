import { ButtonInteraction, MessageFlags, StringSelectMenuInteraction } from 'discord.js';
import { renderReminderCard } from '../../components/reminderCard';
import { renderReminderList } from '../../components/reminderList';
import { findReminderById } from '../../utils/databaseAcces';
import { notActiveText } from '../../utils/reminders';

export async function showPage(interaction: ButtonInteraction, page: string) {
	await interaction.update(await renderReminderList(interaction.user.id, Number(page) || 1));
}

/**
 * Sends a new list that's only visible to the user, instead of replacing the message.
 * Also used for lists sent before v2, which were visible to everyone.
 */
export async function openList(interaction: ButtonInteraction) {
	await interaction.reply({ ...await renderReminderList(interaction.user.id, 1), flags: MessageFlags.Ephemeral });
}

/**
 * Opens a reminder from a message that has to stay as it is
 */
export async function manageReminder(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete || !reminder.receiverIds.includes(userId)) {
		const content = reminder && !reminder.isComplete ? '❌ You don\'t participate in this reminder.' : notActiveText;
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		return;
	}
	await interaction.reply({ ...renderReminderCard(reminder, 'private', userId), flags: MessageFlags.Ephemeral });
}

export async function selectReminder(interaction: StringSelectMenuInteraction) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(interaction.values[0]);
	if (!reminder || reminder.isComplete || !reminder.receiverIds.includes(userId)) {
		await interaction.update(await renderReminderList(userId, 1));
		await interaction.followUp({ content: notActiveText, flags: MessageFlags.Ephemeral });
		return;
	}
	await interaction.update(renderReminderCard(reminder, 'private', userId));
}
