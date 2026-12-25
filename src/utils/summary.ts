import { EmbedBuilder, TimestampStyles, time } from 'discord.js';
import { buttonRow, disableSummaryButton, openListButton } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { getAllUserReminders } from './databaseAcces';
import { CreateReminder } from './DBTypes';
import { hoursToMs, truncate } from './functions';
import { formatRecurrence, fromWallTime, toWallTime } from './recurrence';

const MAX_ITEMS = 10;

/**
 * Returns when the next summary should be sent
 */
export function getNextSummaryDate(hour: number, minute: number, timezone: string, after = new Date()) {
	const today = { ...toWallTime(after, timezone), hour, minute };
	const date = fromWallTime(today, timezone);
	return date > after ? date : fromWallTime({ ...today, day: today.day + 1 }, timezone);
}

function formatReminders(reminders: CreateReminder[], style: 't' | 'f') {
	const lines = reminders.slice(0, MAX_ITEMS).map(reminder => {
		const content = truncate(reminder.reminderContent.replace(/\s+/g, ' ') || 'Reminder', 60);
		return `${ time(reminder.reminderDate, style) } **${ content }**${ reminder.recurrence ? ` · 🔁 ${ formatRecurrence(reminder.recurrence) }` : '' }`;
	});
	if (reminders.length > MAX_ITEMS) lines.push(`…and ${ reminders.length - MAX_ITEMS } more`);
	return lines.join('\n');
}

/**
 * Creates a message with everything that's coming up
 * @param isAutomatic whether the user asked for the summary just now, or enabled the daily summary
 */
export async function renderSummary(userId: string, isAutomatic: boolean, now = new Date()) {
	const inHours = (hours: number) => new Date(now.getTime() + hoursToMs(hours));
	const reminders = await getAllUserReminders(userId);
	const today = reminders.filter(reminder => reminder.reminderDate <= inHours(24));
	const week = reminders.filter(reminder => reminder.reminderDate > inHours(24) && reminder.reminderDate <= inHours(24 * 7));

	const embed = EmbedBuilder.from(OriginalReminderEmbed)
		.setTitle('🗞️ Your daily summary')
		.addFields({ name: '⏳ Next 24 hours', value: truncate(formatReminders(today, TimestampStyles.ShortTime), 1024) || 'Nothing, enjoy your day!' });
	if (week.length > 0) {
		embed.addFields({ name: '📅 Later this week', value: truncate(formatReminders(week, TimestampStyles.ShortDateTime), 1024) });
	}

	return {
		isEmpty: today.length + week.length === 0,
		message: {
			content: isAutomatic ? `🗞️ ${ today.length === 0 ? 'Nothing' : today.length === 1 ? '1 reminder' : `${ today.length } reminders` } in the next 24 hours` : '',
			embeds: [embed],
			components: [isAutomatic ? buttonRow(openListButton(), disableSummaryButton()) : buttonRow(openListButton())],
		},
	};
}
