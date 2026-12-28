import { DiscordAPIError } from 'discord.js';
import { config } from '../config';
import { updateUserbase } from '../monitoring/prometheus';
import { createReminder, deleteReminder, getUserTimezone } from './databaseAcces';
import { CreateReminder } from './DBTypes';
import { stringify } from './functions';
import { logDebug, logError } from './logHelpers';
import { MIN_REPEAT_MINUTES } from './recurrence';
import { ParseError } from './time';

/**
 * Errors that won't go away by trying again (e.g. deleted channel, missing permissions, closed DMs)
 */
export function isPermanentError(err: unknown) {
	return err instanceof DiscordAPIError && [400, 403, 404].includes(err.status);
}

export const notActiveText = '⌛ This reminder isn\'t active anymore.';

export function getParseErrorText(error: ParseError) {
	if (error === 'too-often') return `🐇 That's a bit too often, reminders can repeat every ${ MIN_REPEAT_MINUTES } minutes at most.`;
	if (error === 'unclear-end') return '🏁 I don\'t understand when this should end. Try something like `until 5 june`, `until friday` or `for 2 weeks`.';
	if (error === 'ends-early') return '🏁 That would end before it repeats even once. Choose a later end, or leave it out.';
	if (error === 'unclear-repeat') return '🤔 I don\'t understand how often to repeat this. Try something like `every day at 8am`, `every monday and thursday`, `every 2 weeks` or `on the 1st of every month`.';
	const examples = 'Try something like:\n- `water plants tomorrow at 6pm`\n- `stretch in 45 minutes`\n- `standup every weekday at 9:30`';
	return error === 'past'
		? `⏪ That's in the past, and I can't time travel (yet). ${examples}`
		: `🤔 I couldn't find out when to remind you. ${examples}`;
}

/**
 * Returns the timezone to use for a user and whether they picked it themselves
 */
export async function resolveTimezone(userId: string) {
	const userTimezone = await getUserTimezone(userId);
	return {
		timezone: userTimezone ?? config.defaultTimezone,
		// Displayed until the user picks a timezone
		timezoneHint: userTimezone ? undefined : config.defaultTimezone,
	};
}

/**
 * Saves a reminder before confirming it to the user, so there's never a confirmation for a reminder that doesn't exist.
 * If discord rejects the confirmation, the reminder gets removed again. It's kept for other errors (e.g. timeouts),
 * because the user might have received the confirmation anyway.
 */
export async function saveAndConfirm(reminder: CreateReminder, confirm: () => Promise<unknown>) {
	await createReminder(reminder);
	try {
		await confirm();
	} catch (err) {
		if (err instanceof DiscordAPIError) await deleteReminder(reminder._id);
		logError(`msg="couldn't confirm reminder" id="${ reminder._id }" error="${ stringify(err) }"`);
		throw err;
	}
	updateUserbase(reminder.receiverIds[0]);
	logDebug(`msg="created new reminder" date="${ reminder.reminderDate.toISOString() }"`);
}
