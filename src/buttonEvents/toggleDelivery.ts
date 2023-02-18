import { ButtonInteraction, CacheType, EmbedBuilder } from 'discord.js';
import { getReminderHeaderText, updateUserbase } from '../functions';
import { isUserReminderOwner, findAndToggleDelivery } from '../utils/databaseAcces';

export async function toggleDelivery(interaction: ButtonInteraction<CacheType>) {
	if (!interaction.message.editable) {
		await interaction.reply({ content: '❌ Bot does not have permissions in this channel.', ephemeral: true });
		return;
	}
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);
	let messageId = interaction.message?.id as string;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
	}
	const userId = interaction.user.id;
	// Prometheus logging
	updateUserbase(userId);

	// Check permissions
	const isOwner = await isUserReminderOwner(messageId, userId);
	if (!isOwner) {
		interaction.reply({ content: ':x: You are not the creator of this reminder, did not toggle.', ephemeral: true });
		return;
	}

	const sendInOriginalChannel = await findAndToggleDelivery(messageId);

	interaction.message.edit({ content: getReminderHeaderText(userId, sendInOriginalChannel), allowedMentions: { users: [] } }).catch(() => {
		console.log('level=error msg="couldn\'t use button (missing permissions)"');
	});
	interaction.deferUpdate();
}
