import { ButtonInteraction, MessageFlags, StringSelectMenuInteraction } from 'discord.js';
import { buttonRow, moderateButton } from '../../components/buttons';
import { asPrivate, updateLayout } from '../../components/layout';
import { renderReminderCard } from '../../components/reminderCard';
import { renderReminderList } from '../../components/reminderList';
import { findReminderById } from '../../utils/databaseAcces';
import { ListFilter } from '../../utils/DBTypes';
import { canModerate } from '../../utils/location';
import { notActiveText } from '../../utils/reminders';
import { offerModeration } from '../moderateReminder';

export async function showPage(interaction: ButtonInteraction, page: string, args: string) {
	const [, filter] = args.split(':');
	await updateLayout(interaction, await renderReminderList(interaction.user.id, Number(page) || 1, filter as ListFilter | undefined));
}

export async function openList(interaction: ButtonInteraction) {
	await interaction.reply(asPrivate(await renderReminderList(interaction.user.id, 1)));
}

export async function manageReminder(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete || !reminder.receiverIds.includes(userId)) {
		if (reminder && await offerModeration(interaction, reminder)) return;
		const content = reminder && !reminder.isComplete ? '❌ You don\'t participate in this reminder.' : notActiveText;
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		return;
	}
	const card = renderReminderCard(reminder, 'private', userId);
	if (reminder.receiverIds[0] !== userId && canModerate(interaction, reminder)) card.components[0].addActionRowComponents(buttonRow(moderateButton(reminderId)));
	await interaction.reply(asPrivate(card));
}

// lists sent before v2.1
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
