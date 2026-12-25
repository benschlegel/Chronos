import { ButtonInteraction, MessageFlags } from 'discord.js';
import { findReminderById } from '../../utils/databaseAcces';

/**
 * Deletes the message of a reminder that was already sent
 */
export async function deleteReminderMessage(interaction: ButtonInteraction, reminderId: string) {
	const fail = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};
	if (interaction.inGuild()) {
		const userId = interaction.user.id;
		const { users, roles, everyone } = interaction.message.mentions;
		// In channels, only users that were reminded are allowed to delete the message
		if (!users.has(userId)) return fail('❌ Only people who were reminded can remove this message.');

		if (users.size > 1 || roles.size > 0 || everyone) {
			// Others might not have seen it yet. If the reminder doesn't exist anymore, the message is old enough to be removed by anyone
			const reminder = await findReminderById(reminderId);
			if (reminder && reminder.receiverIds[0] !== userId) return fail('👥 Others were reminded as well, so only the creator can remove this message.');
		}
	}
	// Going through the interaction doesn't require any permissions in the channel
	await interaction.deferUpdate();
	await interaction.deleteReply();
}
