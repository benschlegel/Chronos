import { ButtonInteraction, CacheType, EmbedBuilder } from 'discord.js';
import { allUserRemindersMax } from '../../utils/databaseAcces';

export async function nextPage(interaction: ButtonInteraction<CacheType>) {
	// TODO: refresh list before next

	// Get current page from embed footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);
	const footerText = embed.data?.footer?.text;

	const userId = interaction.message?.id as string;

	if (!footerText) {
		await interaction.reply({ content: '❌ Could not find embed, please run `/list-reminders` again.', ephemeral: true });
		console.log('level=error button="nextPage" error="no embed or footerText" channel="' + interaction.channelId + '"');
		return;
	}

	// get current page from footer text (e.g. "Page 1/2" -> "1")
	let currentPageTemp = footerText.substring(footerText.indexOf(' ' + 1), footerText.length);
	currentPageTemp = currentPageTemp.substring(1, currentPageTemp.indexOf('/'));
	const currentPageIndex: number = +currentPageTemp;

	// Error handling
	const maxPages = await allUserRemindersMax(userId);
	if (currentPageIndex + 1 > maxPages) {
		await interaction.reply({ content: '❌ No next page, please refresh list or try again later.', ephemeral: true });
		console.log('level=error button="nextPage" error="no next page" currentPage="' + currentPageIndex + '" maxPage="' + maxPages + '" channel="' + interaction.channelId + '"');
		return;
	}

	// Get new page content
}
