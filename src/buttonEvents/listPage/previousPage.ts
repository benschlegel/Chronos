import { ButtonInteraction, CacheType, EmbedBuilder } from 'discord.js';
import { componentParamType } from '../../types';
import { listButtonRow2, listButtonRow2DisablePrev } from '../../components/buttons';
import { OriginalReminderEmbed } from '../../components/embeds';
import { remindersToEmbedFields, getReminderListFooterText, stringify } from '../../functions';
import { allUserRemindersMax, getallUserRemindersPage } from '../../utils/databaseAcces';
import { logError } from '../../utils/logHelpers';

export async function previousPage(interaction: ButtonInteraction<CacheType>) {
	// TODO: refresh list before prev

	// Get current page from embed footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);
	const footerTextOld = embed.data?.footer?.text;

	const userId = interaction.user.id as string;

	if (!footerTextOld) {
		await interaction.reply({ content: '❌ Could not find embed, please run `/list-reminders` again.', ephemeral: true });
		console.log('level=error button="prevPage" error="no embed or footerText" channel="' + interaction.channelId + '"');
		return;
	}

	// get current page from footer text (e.g. "Page 1/2" -> "1")
	let currentPageTemp = footerTextOld.substring(footerTextOld.indexOf(' ') + 1, footerTextOld.length);
	currentPageTemp = currentPageTemp.substring(0, currentPageTemp.indexOf('/'));
	const currentPageIndex: number = +currentPageTemp;

	// Error handling
	const maxPages = await allUserRemindersMax(userId);
	// currPage - 1 to get prev page
	const newPageIndex = currentPageIndex - 1;
	if (newPageIndex > maxPages) {
		await interaction.reply({ content: '❌ No previous page, please refresh list or try again later.', ephemeral: true });
		console.log('level=error button="prevPage" error="no previous page" currentPage="' + currentPageIndex + '" maxPage="' + maxPages + '" channel="' + interaction.channelId + '"');
		return;
	}

	// Get new page content
	const userReminders = await getallUserRemindersPage(newPageIndex, userId);
	// Generate response
	const text = 'These are all your active reminders:';
	const fields = remindersToEmbedFields(userReminders, newPageIndex);

	const maxReminderPages = await allUserRemindersMax(userId);
	const footerText = await getReminderListFooterText(userId, newPageIndex, maxReminderPages);

	// Generate embed
	const listEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(fields)
		.setTimestamp(new Date());

	if (maxReminderPages > 0) {
		listEmbed.setFooter({ text: footerText });
	}

	// Add correct button row
	const components: componentParamType = [];
	if (newPageIndex === 1) {
		components.push(listButtonRow2DisablePrev);
	} else {
		components.push(listButtonRow2);
	}

	// Send final reply
	interaction.message.edit({
		content: text,
		embeds: [
			listEmbed,
		],
		components: components,
	}).catch(err => {
		logError(`button="prevPage" id="${ interaction.user.id }" error="${ stringify(err) }"`);
	});

	interaction.deferUpdate();
}
