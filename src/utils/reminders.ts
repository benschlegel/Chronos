import { DiscordAPIError } from 'discord.js';
import { config } from '../config';
import { updateUserbase } from '../monitoring/prometheus';
import { buttonRow, wikiButton } from '../components/buttons';
import { MAX_ACTIVE_REMINDERS } from './constants';
import { createReminder, deleteReminder, getAllUserReminders, getUserSettings } from './databaseAcces';
import { CreateReminder } from './DBTypes';
import { stringify } from './functions';
import { logDebug, logError } from './logHelpers';
import { MIN_REPEAT_MINUTES } from './recurrence';
import { is12HourByDefault, ParseError } from './time';

export function isPermanentError(err: unknown) {
	return err instanceof DiscordAPIError && [400, 403, 404].includes(err.status);
}

export const notActiveText = '⌛ This reminder isn\'t active anymore.';

export const tooManyText = `📚 You already have ${ MAX_ACTIVE_REMINDERS } reminders, which is the limit. Cancel some of them using \`/list-reminders\`, then try again.`;

export async function hasTooManyReminders(userId: string) {
	const reminders = await getAllUserReminders(userId);
	return reminders.filter(({ receiverIds }) => receiverIds[0] === userId).length >= MAX_ACTIVE_REMINDERS;
}

function getParseErrorText(error: ParseError) {
	if (error === 'too-often') return `🐇 That's a bit too often, reminders can repeat every ${ MIN_REPEAT_MINUTES } minutes at most.`;
	if (error === 'unclear-end') return '🏁 I don\'t understand when this should end. Try something like `until 5 june`, `until friday` or `for 2 weeks`.';
	if (error === 'ends-early') return '🏁 That would end before it repeats even once. Choose a later end, or leave it out.';
	if (error === 'unclear-time') return '🕐 I need an exact time. Reminders that repeat can have several, e.g. `every day at 9am and 9pm`. Otherwise, create one reminder for each time.';
	if (error === 'unclear-repeat') return '🤔 I don\'t understand how often to repeat this. Try something like `every day at 8am`, `every monday and thursday`, `every 2 weeks`, `every day at 9am and 9pm` or `on the first monday of every month`.';
	const examples = 'Try something like:\n- `water plants tomorrow at 6pm`\n- `stretch in 45 minutes`\n- `standup every weekday at 9:30`';
	return error === 'past'
		? `⏪ That's in the past, and I can't time travel (yet). ${examples}`
		: `🤔 I couldn't find out when to remind you. ${examples}`;
}

export const withInput = (content: string, input: string) => `${ content }\n\nYou wrote:\n>>> ${ input }`;

export function renderParseError(error: ParseError, input?: string) {
	const isRepeat = error !== 'no-date' && error !== 'past';
	return {
		content: input ? withInput(getParseErrorText(error), input) : getParseErrorText(error),
		components: [buttonRow(isRepeat ? wikiButton('repeating', 'How to repeat reminders') : wikiButton('dates', 'Everything I understand'))],
	};
}

export async function resolveTimezone(userId: string) {
	const settings = await getUserSettings(userId);
	const userTimezone = settings?.timezone;
	const timezone = userTimezone ?? config.defaultTimezone;
	return {
		timezone,
		is12Hour: settings?.is12Hour ?? is12HourByDefault(timezone),
		timezoneHint: userTimezone ? undefined : config.defaultTimezone,
	};
}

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
