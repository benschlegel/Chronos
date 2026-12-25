import { ActionRowBuilder, ButtonBuilder, EmbedBuilder, StringSelectMenuBuilder, TimestampStyles, time } from 'discord.js';
import { config } from '../config';
import { SelectCustomID } from '../types';
import { MAX_ITEMS_PER_PAGE } from '../utils/constants';
import { getUserRemindersPage, getUserTimezone } from '../utils/databaseAcces';
import { getEmojiFromIndex, truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { formatInTimezone } from '../utils/time';
import { buttonRow, listPageButton } from './buttons';
import { OriginalReminderEmbed } from './embeds';

/**
 * Creates a message listing the reminders of a user, including navigation
 */
export async function renderReminderList(userId: string, requestedPage: number) {
	const { reminders, page, maxPages, total } = await getUserRemindersPage(requestedPage, userId);
	const timezone = await getUserTimezone(userId) ?? config.defaultTimezone;

	const embed = EmbedBuilder.from(OriginalReminderEmbed).setTitle('📚 Your reminders');
	const components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];
	const refresh = listPageButton(page, 'refresh').setEmoji('🔄');

	if (reminders.length === 0) {
		embed.setDescription('Nothing coming up! Create a reminder with `/remindme`, or right-click a message → Apps → Remind me about this.');
		return { content: '', embeds: [embed], components: [buttonRow(refresh)] };
	}

	const firstIndex = (page - 1) * MAX_ITEMS_PER_PAGE;
	embed
		.setDescription(reminders.map((reminder, i) => {
			// Line breaks would tear the list apart
			const content = truncate(reminder.reminderContent.replace(/\s+/g, ' ') || 'Reminder', 200);
			const date = `${time(reminder.reminderDate, TimestampStyles.ShortDateTime)} · ${time(reminder.reminderDate, TimestampStyles.RelativeTime)}`;
			const repeats = reminder.recurrence ? ` · 🔁 ${formatRecurrence(reminder.recurrence)}` : '';
			return `${getEmojiFromIndex(firstIndex + i)} **${content}**\n${date}${repeats}`;
		}).join('\n\n'))
		.setFooter({ text: `Page ${page}/${maxPages} · ${total} reminder${total === 1 ? '' : 's'}` });

	const customId: SelectCustomID = 'select-reminder';
	components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
		new StringSelectMenuBuilder()
			.setCustomId(customId)
			.setPlaceholder('Edit or cancel a reminder…')
			.addOptions(reminders.map((reminder, i) => ({
				label: truncate(`${firstIndex + i + 1}. ${reminder.reminderContent.replace(/\s+/g, ' ') || 'Reminder'}`, 100),
				description: formatInTimezone(reminder.reminderDate, timezone),
				value: reminder._id,
			}))),
	));

	components.push(buttonRow(
		listPageButton(page - 1, 'previous').setEmoji('⬅️').setDisabled(page === 1),
		listPageButton(page + 1, 'next').setEmoji('➡️').setDisabled(page === maxPages),
		refresh,
	));

	return { content: '', embeds: [embed], components };
}
