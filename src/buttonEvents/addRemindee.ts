import { ButtonInteraction, MessageFlags } from 'discord.js';
import { updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { updateUserbase } from '../monitoring/prometheus';
import { addReceiverToReminder, findReminderById } from '../utils/databaseAcces';
import { MAX_RECEIVERS } from '../utils/constants';
import { canUserPostIn } from '../utils/location';
import { notActiveText } from '../utils/reminders';

export async function addRemindee(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	updateUserbase(userId);

	const reminder = await findReminderById(reminderId);
	const canSwitch = reminder && !reminder.isComplete && !reminder.sendInOriginalChannel && !reminder.receiverIds.includes(userId);
	const switchToChannel = canSwitch ? await canUserPostIn(interaction, reminder.channelId, reminder.receiverIds[0]) : false;

	const updated = await addReceiverToReminder(reminderId, userId, switchToChannel);
	if (!updated) {
		let content = notActiveText;
		if (reminder && !reminder.isComplete) {
			content = reminder.receiverIds.includes(userId) ? '👍 You\'re already on the list.' : `❌ This reminder is full (${ MAX_RECEIVERS } people).`;
		}
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		return;
	}

	await updateLayout(interaction, renderReminderCard(updated, getCardView(interaction), userId));
	const content = switchToChannel
		? `✅ You will be reminded of this. It's sent in <#${ updated.channelId }> now instead of via DM, so everyone gets the same message.`
		: '✅ You will be reminded of this.';
	await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
}
