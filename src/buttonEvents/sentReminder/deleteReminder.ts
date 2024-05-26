import { ButtonInteraction, CacheType } from 'discord.js';
import { logError, logInfo } from '../../utils/logHelpers';

export async function deleteReminderMessage(interaction: ButtonInteraction<CacheType>) {
	if (interaction.message.deletable) {
		const isDMBased = interaction.channel?.isDMBased();
		// If button was pressed in DM, delete message (no checking of permissions required)
		// If it wasn't in DM, check permissions by getting all mentions of message and
		// checking if interaction user is contained.
		if (!isDMBased) {
			const mentions = interaction.message.mentions;
			const userId = interaction.user.id;
			const mentionedIds = mentions.users.map(x => x.id);

			if (mentionedIds.includes(userId)) {
				deleteMessage(interaction);
			} else {
				await interaction.reply({ content: ':warning: You don\'t have permissions to delete this reminder.', ephemeral: true });
			}
		} else {
			// DM based
			deleteMessage(interaction);
		}
	} else {
		// No permissions to delete message
		const isDMBased = interaction.channel?.isDMBased();
		logError(`msg="bot does not have permission to delete message" channel="${ interaction.message.channelId }" user="${ interaction.user.username }" isDMBased="${ isDMBased }"`);
		await interaction.reply({ content: ':warning: Bot does not have permission to delete message here.', ephemeral: true });
	}
}

function deleteMessage(interaction: ButtonInteraction<CacheType>) {
	interaction.message.delete().then(() => {
		logInfo(`msg="Successfully deleted reminder message" channel="${ interaction.message.channelId }" user="${ interaction.user.username }"`);
	});
}
