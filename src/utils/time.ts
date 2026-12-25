import * as chrono from 'chrono-node';
import { DEFAULT_REMINDER_CONTENT, MAX_REMINDER_LENGTH } from './constants';
import { ParsedReminder, Recurrence } from './DBTypes';
import { truncate } from './functions';
import { convertDays, DAY_TIMES, findRecurrence, fromWallTime, getFirstOccurrence, getRecurrenceTime, RecurrencePhrase, toWallTime, WallTime } from './recurrence';

export type ParseError = 'no-date' | 'past' | 'too-often' | 'end-date' | 'unclear-repeat';
export type ParseResult = { reminder: ParsedReminder, error?: undefined } | { reminder?: undefined, error: ParseError };

const AMOUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|half\\s+an)';
// Belongs to the text of a recurring reminder (e.g. "meditate for 10 minutes every day")
const DURATION_REGEX = new RegExp(`\\bfor\\s+${ AMOUNT }\\s*(?:sec(?:ond)?|min(?:ute)?|h(?:ou)?r)s?\\b`, 'gi');
// When a recurring reminder should end (e.g. "every day for 2 weeks")
const END_AFTER_REGEX = new RegExp(`\\bfor\\s+(?:the\\s+next\\s+)?${ AMOUNT }\\s+(?:day|week|month|year)s?\\b`, 'i');
const UNTIL_REGEX = /(?:\b(?:until|till?)|'till?)\s+(?:the\s+)?(?:end\s+of\s+)?/gi;

const COMMON_TIMEZONES = [
	'Europe/Vienna', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
	'America/Sao_Paulo', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'UTC',
];

export function isValidTimezone(timezone: string) {
	try {
		Intl.DateTimeFormat('en-GB', { timeZone: timezone });
		return true;
	} catch {
		return false;
	}
}

/**
 * Searches timezones by name (e.g. "new york" -> "America/New_York")
 */
export function searchTimezones(query: string, limit = 25) {
	const normalized = query.trim().toLowerCase().replaceAll(' ', '_');
	if (!normalized) return COMMON_TIMEZONES.slice(0, limit);

	const all = new Set([...COMMON_TIMEZONES, ...Intl.supportedValuesOf('timeZone')]);
	return [...all].filter(timezone => timezone.toLowerCase().includes(normalized)).slice(0, limit);
}

/**
 * Returns the offset to UTC in minutes at a specific date (handles daylight saving time)
 * @param timezone name of a timezone or a fixed offset (e.g. "-05:00")
 */
export function getTimezoneOffset(timezone: string, date: Date) {
	const name = /^[+-]/.test(timezone) ? `GMT${ timezone }` : Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
		.formatToParts(date)
		.find(part => part.type === 'timeZoneName')?.value ?? 'GMT';
	const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
	if (!match) return 0;
	const minutes = Number(match[2]) * 60 + Number(match[3]);
	return match[1] === '-' ? -minutes : minutes;
}

/** Formats an offset in a way that's understood by `getTimezoneOffset` (e.g. -300 -> "-05:00") */
function formatOffset(offset: number) {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${ offset < 0 ? '-' : '+' }${ pad(Math.floor(Math.abs(offset) / 60)) }:${ pad(Math.abs(offset) % 60) }`;
}

function parseWithOffset(input: string, now: Date, offset: number) {
	return chrono.parse(input, { instant: now, timezone: offset }, { forwardDate: true })[0];
}

/**
 * Finds the first date in a text. Times are interpreted in the provided timezone.
 */
function findDate(input: string, timezone: string, now: Date) {
	const offsetNow = getTimezoneOffset(timezone, now);
	const result = parseWithOffset(input, now, offsetNow);
	if (!result) return undefined;

	let date = result.date();
	if (Number.isNaN(date.getTime())) return undefined;

	// chrono only knows today's offset, which is wrong if the clocks change before the reminder is due.
	// Durations ("in 200 hours") don't depend on the timezone and must not be corrected.
	const offsetThen = getTimezoneOffset(timezone, date);
	if (offsetThen !== offsetNow) {
		const shifted = parseWithOffset(input, now, offsetNow + 60)?.date();
		const isWallClockTime = shifted?.getTime() !== date.getTime();
		if (isWallClockTime) {
			const corrected = new Date(date.getTime() + (offsetNow - offsetThen) * 60_000);
			// If the clocks skip this time, use the later one (2:30 -> 3:30)
			const exists = getTimezoneOffset(timezone, corrected) === offsetThen;
			date = exists || corrected > date ? corrected : date;
		}
	}

	const { start } = result;
	const wall: WallTime = { year: start.get('year')!, month: start.get('month')! - 1, day: start.get('day')!, hour: start.get('hour')!, minute: start.get('minute') ?? 0 };
	const dayTime = /\b(morning|afternoon|evening|night)\b/i.exec(result.text)?.[1].toLowerCase();
	// Durations always contain the offset that was passed to chrono
	const offset = start.isCertain('timezoneOffset') ? start.get('timezoneOffset')! : offsetNow;
	return {
		date,
		index: result.index,
		text: result.text,
		wall,
		hasTime: start.isCertain('hour'),
		// Hour of "afternoon", "evening"...
		dayTime: dayTime ? DAY_TIMES[dayTime] : undefined,
		// Only set if the text contains a timezone (e.g. "9am EST")
		timezone: offset !== offsetNow ? formatOffset(offset) : undefined,
		hasDate: start.isCertain('day') || start.isCertain('weekday') || start.isCertain('month'),
	};
}

/**
 * Parses a date without any reminder text (e.g. "tomorrow at 9am")
 */
export function parseDate(input: string, timezone: string, now = new Date()): Date | ParseError {
	const found = findDate(input, timezone, now);
	if (!found) return 'no-date';
	return found.date <= now ? 'past' : found.date;
}

/**
 * Splits a text into the date and what the reminder is about
 * (e.g. "remind me to call mom tomorrow at 9am" -> "call mom" + date).
 * Also supports recurring reminders (e.g. "standup every weekday at 9:30")
 */
export function parseReminder(input: string, timezone: string, now = new Date()): ParseResult {
	const phrase = findRecurrence(input);
	if (typeof phrase === 'string') return { error: phrase };
	if (phrase) return parseRecurringReminder(phrase, timezone, now);

	const found = findDate(input, timezone, now);
	if (!found) return { error: 'no-date' };
	if (found.date <= now) return { error: 'past' };
	return { reminder: { reminderContent: getContent(input, found), reminderDate: found.date } };
}

/**
 * Parses only how often something repeats, optionally including a time (e.g. "every day at 8am")
 * @param startDate keeps its time if the text doesn't contain one, and is the earliest day otherwise
 */
export function parseRepeat(input: string, timezone: string, startDate: Date, now = new Date()): { reminderDate: Date, recurrence: Recurrence } | ParseError {
	const phrase = findRecurrence(input);
	if (typeof phrase === 'string') return phrase;
	if (!phrase) return 'unclear-repeat';

	if (!phrase.rest.trim() && !phrase.defaultTime && phrase.dayOfMonth === undefined) {
		return { reminderDate: startDate, recurrence: { ...phrase.rule, anchor: startDate, timezone } };
	}

	const wall = toWallTime(startDate, timezone);
	const startOfDay = fromWallTime({ ...wall, hour: 0, minute: 0 }, timezone);
	const after = new Date(Math.max(now.getTime(), startOfDay.getTime() - 1));
	const defaultTime = phrase.defaultTime ?? { hour: wall.hour, minute: wall.minute };
	const { reminder, error } = parseRecurringReminder({ ...phrase, defaultTime }, timezone, after);
	if (error !== undefined) return error;
	// There was something else in the text
	if (!reminder.recurrence || reminder.reminderContent !== DEFAULT_REMINDER_CONTENT) return 'unclear-repeat';
	return { reminderDate: reminder.reminderDate, recurrence: reminder.recurrence };
}

/**
 * Checks if a recurring reminder should end at some point, which isn't supported
 */
function hasEndDate(input: string, timezone: string, now: Date) {
	if (END_AFTER_REGEX.test(input)) return true;
	return [...input.matchAll(UNTIL_REGEX)].some(match => findDate(input.slice(match.index + match[0].length), timezone, now)?.index === 0);
}

function parseRecurringReminder(phrase: RecurrencePhrase, timezone: string, now: Date): ParseResult {
	if (hasEndDate(phrase.rest, timezone, now)) return { error: 'end-date' };

	// The length has to stay the same, because the position of the date is used to remove it from the text
	const found = findDate(phrase.rest.replace(DURATION_REGEX, text => '_'.repeat(text.length)), timezone, now);
	const writtenTimezone = found?.timezone ?? timezone;
	const reminderDate = getFirstOccurrence(phrase, found, writtenTimezone, now);
	if (reminderDate <= now) return { error: 'past' };
	const recurrence: Recurrence = { ...convertDays(phrase.rule, writtenTimezone, timezone, reminderDate), anchor: reminderDate, timezone };

	// Remember the actual time if the clocks skip it on the first day, otherwise all others would be off as well
	if (writtenTimezone === timezone && phrase.rule.unit !== 'minute' && phrase.rule.unit !== 'hour') {
		const time = getRecurrenceTime(phrase, found);
		const first = toWallTime(reminderDate, timezone);
		if (first.hour !== time.hour || first.minute !== time.minute) recurrence.time = time;
	}
	return { reminder: { reminderContent: getContent(phrase.rest, found), reminderDate, recurrence } };
}

/**
 * Returns what's left of a text without the date
 */
function getContent(input: string, date?: { index: number, text: string }) {
	const parts = [input];
	if (date) {
		// Remove words that belong to the date (e.g. "meeting on 3/4"), but keep "turn the light on tomorrow"
		const preposition = /^(\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(date.text)
			? /(^|\s)(on|at|by|from|until|starting|beginning)\s*$/i
			: /(^|\s)(at|by|from|until|starting|beginning)\s*$/i;
		parts.splice(0, 1, input.slice(0, date.index).replace(preposition, ''), input.slice(date.index + date.text.length));
	}
	const content = parts
		.map(part => part.trim())
		.filter(Boolean)
		.join(' ')
		.replace(/ {2,}/g, ' ')
		.replace(/^remind me\b\s*/i, '')
		.replace(/^(to|that|about)\s+/i, '')
		.trim();
	return truncate(content, MAX_REMINDER_LENGTH) || DEFAULT_REMINDER_CONTENT;
}

/**
 * Formats a date for places that can't use discord timestamps (e.g. autocomplete, text inputs).
 * The result can be parsed again using `parseDate`.
 */
export function formatInTimezone(date: Date, timezone: string) {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
	}).format(date);
}

export function formatClock(date: Date, timezone: string) {
	return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

/**
 * Parses a time without a date (e.g. "8am")
 */
export function parseTimeOfDay(input: string) {
	const text = input.trim();
	// chrono ignores plain numbers
	const found = findDate(/^\d{1,2}$/.test(text) ? `at ${ text }:00` : text, 'UTC', new Date());
	return found?.hasTime && !found.hasDate ? { hour: found.wall.hour, minute: found.wall.minute } : undefined;
}
