import { getAllUserReminders } from './databaseAcces';
import { CreateReminder } from './DBTypes';
import { fromWallTime, getNextOccurrence, toWallTime } from './recurrence';

// e.g. 9am in Vienna -> 9am in Tokyo
export function moveToTimezone({ reminderDate, recurrence, timezone: dateTimezone }: CreateReminder, timezone: string, now = new Date()) {
	const from = recurrence?.timezone ?? dateTimezone;
	if (!from || from === timezone || recurrence?.isFixed) return undefined;
	const move = (date: Date) => fromWallTime(toWallTime(date, from), timezone);

	const moved = move(reminderDate);
	if (!recurrence) return moved > now ? { reminderDate: moved, timezone } : undefined;

	if (recurrence.unit === 'minute' || recurrence.unit === 'hour') return undefined;
	const anchor = move(recurrence.anchor);
	// keeps seconds
	const until = recurrence.until && new Date(move(recurrence.until).getTime() + recurrence.until.getTime() % 60_000);
	const changed = { ...recurrence, anchor, timezone, ...(until && { until }) };
	const next = getNextOccurrence(changed, new Date(Math.max(now.getTime(), moved.getTime() - 1)));
	return next && { reminderDate: next, recurrence: changed };
}

export async function findMovableReminders(userId: string, timezone: string) {
	const reminders = await getAllUserReminders(userId);
	return reminders.flatMap(reminder => {
		const isPersonal = reminder.receiverIds.length === 1 && !reminder.mention;
		const changes = isPersonal ? moveToTimezone(reminder, timezone) : undefined;
		return changes && changes.reminderDate.getTime() !== reminder.reminderDate.getTime() ? [{ reminder, changes }] : [];
	});
}
