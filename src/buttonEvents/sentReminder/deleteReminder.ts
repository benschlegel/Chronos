import { ButtonInteraction, CacheType } from 'discord.js';

export async function deleteReminderMessage(interaction: ButtonInteraction<CacheType>) {
	if (interaction.message.deletable) {
		interaction.message.delete().then(() => {
			console.log('level=info msg="Successfully deleted reminder message" channel="' + interaction.message.channelId + '" user="' + interaction.user.username + '"');
		});
	} else {
		const isDMBased = interaction.channel?.isDMBased();
		console.log('level=error msg="bot does not have permission to delete message" channel="' + interaction.message.channelId + '" user="' + interaction.user.username + '" isDMBased="' + isDMBased + '"');
		await interaction.reply({ content: ':warning: Bot does not have permission to delete message here.', ephemeral: true });
	}
}
