import { ButtonInteraction, MessageFlags } from 'discord.js';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { updateUserbase } from '../monitoring/prometheus';
import { addReceiverToReminder, findReminderById } from '../utils/databaseAcces';
import { MAX_RECEIVERS } from '../utils/constants';
import { notActiveText } from '../utils/reminders';

export async function addRemindee(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	updateUserbase(userId);

	const updated = await addReceiverToReminder(reminderId, userId);
	if (!updated) {
		const reminder = await findReminderById(reminderId);
		let content = notActiveText;
		if (reminder && !reminder.isComplete) {
			content = reminder.receiverIds.includes(userId) ? '👍 You\'re already on the list.' : `❌ This reminder is full (${ MAX_RECEIVERS } people).`;
		}
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		return;
	}

	await interaction.update(renderReminderCard(updated, getCardView(interaction), userId));
	await interaction.followUp({ content: '✅ You will be reminded of this.', flags: MessageFlags.Ephemeral });
}
