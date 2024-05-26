import { ButtonInteraction, CacheType, EmbedBuilder } from 'discord.js';
import { updateUserbase } from '../utils/functions';
import { addReceiverToReminder } from '../utils/databaseAcces';

export async function addRemindee(interaction: ButtonInteraction<CacheType>) {
	// Check if used in '/show', parse messageId from footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);

	// Database access
	let messageId = interaction.message?.id as string;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
	}
	const userId = interaction.user.id;
	// Prometheus logging
	updateUserbase(userId);

	// Add to db
	addReceiverToReminder(messageId, userId);
	await interaction.reply({ content: ':white_check_mark: You will be reminded of this.', ephemeral: true });
}
