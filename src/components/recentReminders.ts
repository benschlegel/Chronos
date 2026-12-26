import { TimestampStyles, time } from 'discord.js';
import { getRecentReminders } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { truncate } from '../utils/functions';
import { SnoozePreset } from '../utils/snooze';
import { buttonRow, listPageButton, openRecentButton, recentListButton, restoreButton, snoozeButtons } from './buttons';
import { createContainer, layoutMessage, textBlock, textWithButton } from './layout';

// Messages are limited to 40 components
const MAX_RECENT = 8;

const allRemindersButton = () => listPageButton(1, 'all').setEmoji('📚').setLabel('All reminders');

function formatStatus({ isCanceled, completedAt }: CreateReminder) {
	return `${ isCanceled ? 'Canceled' : 'Sent' }${ completedAt ? ` ${ time(completedAt, TimestampStyles.RelativeTime) }` : '' }`;
}

/**
 * Creates a message listing reminders that were sent or canceled in the last days
 */
export async function renderRecentList(userId: string) {
	const reminders = await getRecentReminders(userId, MAX_RECENT);
	const container = createContainer().addTextDisplayComponents(textBlock('### 🕘 Recently done'));
	for (const reminder of reminders) {
		const content = truncate(reminder.reminderContent.replace(/\s+/g, ' ') || 'Reminder', 200);
		container.addSectionComponents(textWithButton(`${ reminder.isCanceled ? '✕' : '✓' } **${ content }**\n${ formatStatus(reminder) }`, openRecentButton(reminder._id)));
	}
	container.addTextDisplayComponents(textBlock(reminders.length === 0 ? 'Nothing here yet.' : '-# Reminders are deleted after 7 days.'));
	return layoutMessage(container, [buttonRow(allRemindersButton())]);
}

/**
 * Creates a message for a reminder that isn't active anymore, to get reminded of it again
 */
export function renderRecentCard(reminder: CreateReminder, viewerId: string, presets: SnoozePreset[]) {
	const container = createContainer().addTextDisplayComponents(
		textBlock(`### ${ reminder.isCanceled ? '✕' : '✓' } ${ truncate(reminder.reminderContent || 'Reminder', 1500) }`),
		textBlock(`${ formatStatus(reminder) }${ reminder.messageUrl ? `\n🔗 [Jump to message](${ reminder.messageUrl })` : '' }\n\nRemind me again in:`),
	);
	const canRestore = reminder.isCanceled && reminder.receiverIds[0] === viewerId && reminder.reminderDate > new Date();
	return layoutMessage(container, [
		buttonRow(...snoozeButtons(reminder._id, presets)),
		buttonRow(...(canRestore ? [restoreButton(reminder._id)] : []), recentListButton('Back'), allRemindersButton()),
	]);
}
