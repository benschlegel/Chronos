import { ButtonInteraction, MessageFlags, StringSelectMenuInteraction } from 'discord.js';
import { asPrivate, updateLayout } from '../../components/layout';
import { renderReminderCard } from '../../components/reminderCard';
import { renderReminderList } from '../../components/reminderList';
import { findReminderById } from '../../utils/databaseAcces';
import { notActiveText } from '../../utils/reminders';

export async function showPage(interaction: ButtonInteraction, page: string) {
	await updateLayout(interaction, await renderReminderList(interaction.user.id, Number(page) || 1));
}

/**
 * Sends a new list that's only visible to the user, instead of replacing the message.
 * Also used for lists sent before v2, which were visible to everyone.
 */
export async function openList(interaction: ButtonInteraction) {
	await interaction.reply(asPrivate(await renderReminderList(interaction.user.id, 1)));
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
	await interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId)));
}

/** Used by lists sent before v2.1 */
export async function selectReminder(interaction: StringSelectMenuInteraction) {
	await openReminder(interaction, interaction.values[0]);
}

export async function openReminder(interaction: ButtonInteraction | StringSelectMenuInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete || !reminder.receiverIds.includes(userId)) {
		await updateLayout(interaction, await renderReminderList(userId, 1));
		await interaction.followUp({ content: notActiveText, flags: MessageFlags.Ephemeral });
		return;
	}
	await updateLayout(interaction, renderReminderCard(reminder, 'private', userId));
}
