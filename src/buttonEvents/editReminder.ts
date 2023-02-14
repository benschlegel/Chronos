import { ButtonInteraction, CacheType } from 'discord.js';

export async function editReminder(interaction: ButtonInteraction<CacheType>) {
	await interaction.reply({ content: ':warning: This function is not implemented yet, please check back later', ephemeral: true });
}
