import { TimestampStyles, time } from 'discord.js';
import { getUserRemindersPage } from '../utils/databaseAcces';
import { ListFilter } from '../utils/DBTypes';
import { getEmojiFromIndex, truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { buttonRow, listPageButton, openReminderButton, recentListButton, wikiButton } from './buttons';
import { createContainer, layoutMessage, textBlock, textWithButton } from './layout';

const TITLES = { dm: '### ✉️ Your reminders via DM', channel: '### 📢 Your reminders in channels' };

export async function renderReminderList(userId: string, requestedPage: number, filter?: ListFilter) {
	const { reminders, numbers, page, maxPages, total, hidden } = await getUserRemindersPage(requestedPage, userId, filter);
	const container = createContainer().addTextDisplayComponents(textBlock(filter ? TITLES[filter] : '### 📚 Your reminders'));
	const refresh = listPageButton(page, 'refresh', filter).setEmoji('🔄');
	const showAll = hidden > 0 ? [listPageButton(1, 'all').setEmoji('📚').setLabel(`Show all (${ total + hidden })`)] : [];

	if (reminders.length === 0 && hidden > 0) {
		container.addTextDisplayComponents(textBlock('Nothing coming up here.'));
		return layoutMessage(container, [buttonRow(refresh, ...showAll)]);
	}
	if (reminders.length === 0) {
		container.addTextDisplayComponents(textBlock('Nothing coming up! Create a reminder with `/remindme`, or right-click a message → Apps → Remind me about this.'));
		return layoutMessage(container, [buttonRow(refresh, recentListButton(), wikiButton())]);
	}

	reminders.forEach((reminder, i) => {
		const content = truncate(reminder.reminderContent.replace(/\s+/g, ' ') || 'Reminder', 200);
		const date = `${ time(reminder.reminderDate, TimestampStyles.ShortDateTime) } · ${ time(reminder.reminderDate, TimestampStyles.RelativeTime) }`;
		const repeats = reminder.recurrence ? `\n🔁 ${ formatRecurrence(reminder.recurrence) }` : '';
		const number = getEmojiFromIndex(numbers[i] - 1);
		container.addSectionComponents(textWithButton(`${ number } **${ content }**\n${ date }${ repeats }`, openReminderButton(reminder._id)));
	});
	container.addTextDisplayComponents(textBlock(`-# Page ${ page }/${ maxPages } · ${ total } reminder${ total === 1 ? '' : 's' }`));

	return layoutMessage(container, [buttonRow(
		listPageButton(page - 1, 'previous', filter).setEmoji('⬅️').setDisabled(page === 1),
		listPageButton(page + 1, 'next', filter).setEmoji('➡️').setDisabled(page === maxPages),
		refresh,
		...(showAll.length > 0 ? showAll : [recentListButton()]),
	)]);
}
