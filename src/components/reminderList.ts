import { TimestampStyles, time } from 'discord.js';
import { MAX_ITEMS_PER_PAGE } from '../utils/constants';
import { getUserRemindersPage } from '../utils/databaseAcces';
import { getEmojiFromIndex, truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { buttonRow, listPageButton, openReminderButton, recentListButton } from './buttons';
import { createContainer, layoutMessage, textBlock, textWithButton } from './layout';

/**
 * Creates a message listing the reminders of a user, including navigation
 */
export async function renderReminderList(userId: string, requestedPage: number) {
	const { reminders, page, maxPages, total } = await getUserRemindersPage(requestedPage, userId);
	const container = createContainer().addTextDisplayComponents(textBlock('### 📚 Your reminders'));
	const refresh = listPageButton(page, 'refresh').setEmoji('🔄');

	if (reminders.length === 0) {
		container.addTextDisplayComponents(textBlock('Nothing coming up! Create a reminder with `/remindme`, or right-click a message → Apps → Remind me about this.'));
		return layoutMessage(container, [buttonRow(refresh, recentListButton())]);
	}

	reminders.forEach((reminder, i) => {
		// Line breaks would tear the list apart
		const content = truncate(reminder.reminderContent.replace(/\s+/g, ' ') || 'Reminder', 200);
		const date = `${ time(reminder.reminderDate, TimestampStyles.ShortDateTime) } · ${ time(reminder.reminderDate, TimestampStyles.RelativeTime) }`;
		const repeats = reminder.recurrence ? `\n🔁 ${ formatRecurrence(reminder.recurrence) }` : '';
		const number = getEmojiFromIndex((page - 1) * MAX_ITEMS_PER_PAGE + i);
		container.addSectionComponents(textWithButton(`${ number } **${ content }**\n${ date }${ repeats }`, openReminderButton(reminder._id)));
	});
	container.addTextDisplayComponents(textBlock(`-# Page ${ page }/${ maxPages } · ${ total } reminder${ total === 1 ? '' : 's' }`));

	return layoutMessage(container, [buttonRow(
		listPageButton(page - 1, 'previous').setEmoji('⬅️').setDisabled(page === 1),
		listPageButton(page + 1, 'next').setEmoji('➡️').setDisabled(page === maxPages),
		refresh,
		recentListButton(),
	)]);
}
