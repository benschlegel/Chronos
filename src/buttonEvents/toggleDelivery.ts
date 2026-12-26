import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, toggleReminderDelivery } from '../utils/databaseAcces';
import { canPostInChannel } from '../utils/functions';
import { canUserPostIn } from '../utils/location';
import { notActiveText } from '../utils/reminders';

export async function toggleDelivery(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const fail = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};

	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete) return fail(notActiveText);
	if (reminder.receiverIds[0] !== userId) return fail('❌ Only the creator can change how this reminder is sent.');
	// Permissions of the bot are only known for the current channel
	if (!reminder.sendInOriginalChannel && reminder.channelId === interaction.channelId && !canPostInChannel(interaction)) {
		return fail('❌ I\'m not allowed to send messages in this channel.');
	}

	if (!reminder.sendInOriginalChannel && !await canUserPostIn(interaction, reminder.channelId)) {
		return fail(`❌ You're not allowed to send messages in <#${ reminder.channelId }>, so I can only remind you via DM.`);
	}

	const updated = await toggleReminderDelivery(reminderId, userId);
	if (!updated) return fail(notActiveText);
	await updateLayout(interaction, renderReminderCard(updated, getCardView(interaction), userId));
}
