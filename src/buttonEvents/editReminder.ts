import { ButtonInteraction, CacheType } from 'discord.js';
import { updateUserbase } from '../functions';

export async function editReminder(interaction: ButtonInteraction<CacheType>) {
	// Prometheus logging
	const userId = interaction.user.id;
	updateUserbase(userId);
	await interaction.reply({ content: ':warning: This function is not implemented yet, please check back later', ephemeral: true });
}
