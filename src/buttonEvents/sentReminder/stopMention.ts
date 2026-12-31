import { ButtonInteraction, MessageFlags } from 'discord.js';
import { findReminderById, removeMention } from '../../utils/databaseAcces';
import { notActiveText } from '../../utils/reminders';

export async function stopMention(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	let content = '🔕 You won\'t be mentioned in this reminder anymore.';
	if (!await removeMention(reminderId, userId)) {
		const reminder = await findReminderById(reminderId);
		if (!reminder) content = notActiveText;
		else if (reminder.receiverIds.includes(userId)) content = '👥 You take part in this reminder. To leave it, open it in `/list-reminders`.';
		else if (reminder.mention) content = '❌ Only the person who was mentioned can use this.';
		else content = '👍 Nobody else is mentioned in this reminder anymore.';
	}
	await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}
