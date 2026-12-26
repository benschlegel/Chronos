import { ButtonInteraction, MessageFlags } from 'discord.js';
import { asPrivate, updateLayout, LayoutMessage } from '../../components/layout';
import { renderRecentCard, renderRecentList } from '../../components/recentReminders';
import { getCardView } from '../../components/reminderCard';
import { findReminderById } from '../../utils/databaseAcces';
import { getSnoozePresets } from '../../utils/snooze';

/** Never replaces messages that others can see */
async function show(interaction: ButtonInteraction, message: LayoutMessage) {
	if (getCardView(interaction) === 'private') {
		await updateLayout(interaction, message);
	} else {
		await interaction.reply(asPrivate(message));
	}
}

export async function showRecentList(interaction: ButtonInteraction) {
	await show(interaction, await renderRecentList(interaction.user.id));
}

export async function openRecentReminder(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder?.isComplete || !reminder.receiverIds.includes(userId)) {
		await show(interaction, await renderRecentList(userId));
		await interaction.followUp({ content: '⌛ This reminder isn\'t part of the list anymore.', flags: MessageFlags.Ephemeral });
		return;
	}
	await show(interaction, renderRecentCard(reminder, userId, await getSnoozePresets([userId])));
}
