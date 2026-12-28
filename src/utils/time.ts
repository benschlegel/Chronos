import * as chrono from 'chrono-node';
import { DEFAULT_REMINDER_CONTENT, MAX_REMINDER_LENGTH } from './constants';
import { ParsedReminder, Recurrence, RecurrenceUnit } from './DBTypes';
import { truncate } from './functions';
import { convertDays, DAY_TIMES, findRecurrence, fromWallTime, getFirstOccurrence, getNextOccurrence, getRecurrenceTime, NUMBERS, RecurrencePhrase, toWallTime, WallTime } from './recurrence';

export type ParseError = 'no-date' | 'past' | 'too-often' | 'unclear-end' | 'ends-early' | 'unclear-repeat';
export type ParseResult = { reminder: ParsedReminder, error?: undefined } | { reminder?: undefined, error: ParseError };

const AMOUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|half\\s+an)';
// Belongs to the text of a recurring reminder (e.g. "meditate for 10 minutes every day")
const DURATION_REGEX = new RegExp(`\\bfor\\s+(?:\\d+h\\d+(?:m(?:in)?)?|${ AMOUNT }\\s*(?:sec(?:ond)?|min(?:ute)?|h(?:ou)?r)s?)\\b`, 'gi');
// e.g. "2h45", but not "at 14h30" because that's a time
const SHORT_DURATION_REGEX = /(?<!\bat\s+)(?<![\w.,:])\d{1,3}h[0-5]?\d(?![\w:]|[.,]\d)/gi;
const PREFIXED_SHORT_DURATION_REGEX = new RegExp(`(?<=\\b(?:in|within)\\s+)${ SHORT_DURATION_REGEX.source }`, 'gi');
// When a recurring reminder should end (e.g. "every day for 2 weeks")
const END_AFTER_REGEX = new RegExp(`\\bfor\\s+(?:the\\s+next\\s+)?(${ AMOUNT })\\s+(day|week|month|year)s?\\b`, 'i');
const UNTIL_REGEX = /(?:\b(?:until|till?)|'till?)\s+(?:the\s+)?(end\s+of\s+(?:the\s+|this\s+)?)?/gi;
// e.g. "until the end of next month"
const END_OF_UNIT_REGEX = /^(next\s+)?(day|week|month|year)\b/i;

export const COMMON_TIMEZONES = [
	'Europe/Vienna', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
	'America/Sao_Paulo', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'UTC',
];

const MAX_FORMATTERS = 200;
const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Creating a formatter is much slower than using it, and autocomplete needs several of them on every key press
 */
function getFormatter(locale: string, options: Intl.DateTimeFormatOptions) {
	const key = `${ locale }:${ JSON.stringify(options) }`;
	let formatter = formatters.get(key);
	if (!formatter) {
		// Users can pick any timezone, don't keep all of them forever
		if (formatters.size >= MAX_FORMATTERS) formatters.delete(formatters.keys().next().value!);
		formatter = new Intl.DateTimeFormat(locale, options);
		formatters.set(key, formatter);
	}
	return formatter;
}

let allTimezones: string[] | undefined;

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

	allTimezones ??= [...new Set([...COMMON_TIMEZONES, ...Intl.supportedValuesOf('timeZone')])];
	return allTimezones.filter(timezone => timezone.toLowerCase().includes(normalized)).slice(0, limit);
}

/**
 * Returns the offset to UTC in minutes at a specific date (handles daylight saving time)
 * @param timezone name of a timezone or a fixed offset (e.g. "-05:00")
 */
export function getTimezoneOffset(timezone: string, date: Date) {
	const name = /^[+-]/.test(timezone) ? `GMT${ timezone }` : getFormatter('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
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
 * Adds the missing unit to short durations ("2h45" -> "2h45m"), because chrono ignores them otherwise
 * @returns the new text and a function to convert its positions back to the original text
 */
function expandDurations(input: string, regex: RegExp) {
	const ends = [...input.matchAll(regex)].map(match => match.index + match[0].length);
	return {
		expanded: input.replace(regex, '$&m'),
		toOriginal: (position: number) => position - ends.filter((end, i) => end + i < position).length,
	};
}

/**
 * Finds the first date in a text. Times are interpreted in the provided timezone.
 */
function findDate(input: string, timezone: string, now: Date) {
	const offsetNow = getTimezoneOffset(timezone, now);
	let { expanded, toOriginal } = expandDurations(input, PREFIXED_SHORT_DURATION_REGEX);
	let result = parseWithOffset(expanded, now, offsetNow);
	if (!result) {
		// Without "in", it might belong to the text (e.g. "2h45 movie tomorrow at 9am"), so other dates are preferred
		({ expanded, toOriginal } = expandDurations(input, SHORT_DURATION_REGEX));
		if (expanded !== input) result = parseWithOffset(expanded, now, offsetNow);
	}
	if (!result) return undefined;

	let date = result.date();
	if (Number.isNaN(date.getTime())) return undefined;

	// chrono only knows today's offset, which is wrong if the clocks change before the reminder is due.
	// Durations ("in 200 hours") don't depend on the timezone and must not be corrected.
	const offsetThen = getTimezoneOffset(timezone, date);
	if (offsetThen !== offsetNow) {
		const shifted = parseWithOffset(expanded, now, offsetNow + 60)?.date();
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
	const hasTime = start.isCertain('hour');
	const hasDay = start.isCertain('day');
	const dayTime = /\b(morning|afternoon|evening|night)\b/i.exec(result.text)?.[1].toLowerCase();
	// chrono would use 6am, but "every morning" is later as well
	if (dayTime === 'morning' && !hasTime) {
		wall.hour = DAY_TIMES.morning;
		date = fromWallTime(wall, timezone);
	}
	// Durations always contain the offset that was passed to chrono
	const offset = start.isCertain('timezoneOffset') ? start.get('timezoneOffset')! : offsetNow;
	const index = toOriginal(result.index);
	return {
		date,
		index,
		text: input.slice(index, toOriginal(result.index + result.text.length)),
		wall,
		hasTime,
		hasDay,
		hasWeekday: start.isCertain('weekday'),
		// Hour of "afternoon", "evening"...
		dayTime: dayTime ? DAY_TIMES[dayTime] : undefined,
		// Only set if the text contains a timezone (e.g. "9am EST")
		timezone: offset !== offsetNow ? formatOffset(offset) : undefined,
		hasDate: hasDay || start.isCertain('weekday') || start.isCertain('month'),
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
	if (findRecurrence(input) !== undefined) {
		const { rest, ending } = splitEnding(input, timezone, now);
		const phrase = findRecurrence(rest);
		if (typeof phrase === 'string' || !phrase) return { error: phrase ?? 'unclear-repeat' };
		return parseRecurringReminder(phrase, timezone, now, ending);
	}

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
	const { rest, ending } = splitEnding(input, timezone, now);
	const phrase = findRecurrence(rest);
	if (typeof phrase === 'string') return phrase;
	if (!phrase) return 'unclear-repeat';

	if (!phrase.rest.trim() && !phrase.defaultTime && phrase.dayOfMonth === undefined && !ending?.time) {
		const recurrence = addEnding({ ...phrase.rule, anchor: startDate, timezone }, ending);
		return typeof recurrence === 'string' ? recurrence : { reminderDate: startDate, recurrence };
	}

	const wall = toWallTime(startDate, timezone);
	const startOfDay = fromWallTime({ ...wall, hour: 0, minute: 0 }, timezone);
	const after = new Date(Math.max(now.getTime(), startOfDay.getTime() - 1));
	const defaultTime = phrase.defaultTime ?? { hour: wall.hour, minute: wall.minute };
	const { reminder, error } = parseRecurringReminder({ ...phrase, defaultTime }, timezone, after, ending);
	if (error !== undefined) return error;
	// There was something else in the text
	if (!reminder.recurrence || reminder.reminderContent !== DEFAULT_REMINDER_CONTENT) return 'unclear-repeat';
	return { reminderDate: reminder.reminderDate, recurrence: reminder.recurrence };
}

type Ending = {
	until?: Date,
	// e.g. "for 2 weeks"
	length?: { amount: number, unit: RecurrenceUnit },
	// Time of the end date, which might be the time of the reminder instead ("every day until june 5 at 9am")
	time?: { hour: number, minute: number },
	// Only a time ("until 5pm"), which isn't an end date for daily reminders
	isTimeOnly?: boolean,
};

const LAST_MOMENT = 59_999;
const endOfDay = (wall: WallTime, timezone: string) => new Date(fromWallTime({ ...wall, hour: 23, minute: 59 }, timezone).getTime() + LAST_MOMENT);

/**
 * Finds out when a recurring reminder should end (e.g. "until june" or "for 2 weeks") and removes it from the text
 */
function splitEnding(input: string, timezone: string, now: Date): { rest: string, ending?: Ending } {
	const remove = (index: number, length: number) => `${ input.slice(0, index) } ${ input.slice(index + length) }`;

	const length = END_AFTER_REGEX.exec(input);
	if (length) {
		const text = length[1].toLowerCase();
		const amount = ['a', 'an', 'one'].includes(text) ? 1 : NUMBERS[text] ?? Number(text);
		return { rest: remove(length.index, length[0].length), ending: { length: { amount, unit: length[2].toLowerCase() as RecurrenceUnit } } };
	}

	for (const match of input.matchAll(UNTIL_REGEX)) {
		const text = input.slice(match.index + match[0].length);
		const found = findEndDate(text, Boolean(match[1]), timezone, now);
		if (found) return { rest: remove(match.index, match[0].length + found.length), ending: found.ending };
	}
	return { rest: input };
}

/**
 * @param isEndOf whether the text comes after "end of", so "june" includes the whole month
 */
function findEndDate(text: string, isEndOf: boolean, timezone: string, now: Date): { length: number, ending: Ending } | undefined {
	const today = toWallTime(now, timezone);
	const unit = isEndOf && END_OF_UNIT_REGEX.exec(text);
	if (unit) {
		const offset = unit[1] ? 1 : 0;
		const weekday = new Date(Date.UTC(today.year, today.month, today.day)).getUTCDay();
		const last = {
			day: { ...today, day: today.day + offset },
			// Weeks end on sunday
			week: { ...today, day: today.day + (7 - weekday) % 7 + offset * 7 },
			month: { ...today, month: today.month + 1 + offset, day: 0 },
			year: { ...today, year: today.year + 1 + offset, month: 0, day: 0 },
		}[unit[2].toLowerCase() as 'day' | 'week' | 'month' | 'year'];
		return { length: unit[0].length, ending: { until: endOfDay(last, timezone) } };
	}

	const year = /^20\d\d\b/.exec(text);
	if (year) return { length: 4, ending: { until: endOfDay({ ...today, year: Number(year[0]) + (isEndOf ? 1 : 0), month: 0, day: 0 }, timezone) } };

	const found = findDate(text, timezone, now);
	if (found?.index !== 0) return undefined;
	const { wall, hasDay, hasWeekday, hasDate, hasTime } = found;
	const { length } = found.text;
	if (!hasDate) return { length, ending: { until: found.date, isTimeOnly: true } };

	const last = { ...wall };
	if (!hasDay && !hasWeekday) {
		// "until june" doesn't include june
		if (isEndOf) last.month++;
		last.day = 0;
	} else if (!hasDay && wall.year === today.year && wall.month === today.month && wall.day === today.day) {
		// "until friday" is next week if it's already friday
		last.day += 7;
	}
	return {
		length,
		ending: { until: endOfDay(last, timezone), ...(hasTime && { time: { hour: wall.hour, minute: wall.minute } }) },
	};
}

function addEnding(recurrence: Recurrence, ending?: Ending): Recurrence | ParseError {
	if (!ending) return recurrence;
	const { unit, anchor, timezone } = recurrence;
	const isWithinDay = unit === 'minute' || unit === 'hour';
	if (ending.isTimeOnly && !isWithinDay) return 'unclear-end';

	let { until } = ending;
	// Reminders that are due once a day include the whole last day
	if (until && ending.time && isWithinDay) {
		until = fromWallTime({ ...toWallTime(until, timezone), ...ending.time }, timezone);
	}
	if (ending.length) {
		const { amount, unit: lengthUnit } = ending.length;
		if (!(amount > 0)) return 'unclear-end';
		const end = toWallTime(anchor, timezone);
		if (lengthUnit === 'day') end.day += amount;
		if (lengthUnit === 'week') end.day += amount * 7;
		if (lengthUnit === 'month') end.month += amount;
		if (lengthUnit === 'year') end.year += amount;
		// The first day counts as well, "for 2 days" is today and tomorrow
		until = isWithinDay ? new Date(fromWallTime(end, timezone).getTime() - 1) : endOfDay({ ...end, day: end.day - 1 }, timezone);
	}

	const result = { ...recurrence, until };
	return getNextOccurrence(result, anchor) ? result : 'ends-early';
}

function parseRecurringReminder(phrase: RecurrencePhrase, timezone: string, now: Date, ending?: Ending): ParseResult {
	// The length has to stay the same, because the position of the date is used to remove it from the text
	const found = findDate(phrase.rest.replace(DURATION_REGEX, text => '_'.repeat(text.length)), timezone, now);
	const writtenTimezone = found?.timezone ?? timezone;
	if (ending?.time && !found?.hasTime) phrase = { ...phrase, defaultTime: ending.time };
	const reminderDate = getFirstOccurrence(phrase, found, writtenTimezone, now);
	if (reminderDate <= now) return { error: 'past' };
	const recurrence: Recurrence = { ...convertDays(phrase.rule, writtenTimezone, timezone, reminderDate), anchor: reminderDate, timezone };

	// Remember the actual time if the clocks skip it on the first day, otherwise all others would be off as well
	if (writtenTimezone === timezone && phrase.rule.unit !== 'minute' && phrase.rule.unit !== 'hour') {
		const time = getRecurrenceTime(phrase, found);
		const first = toWallTime(reminderDate, timezone);
		if (first.hour !== time.hour || first.minute !== time.minute) recurrence.time = time;
	}
	const limited = addEnding(recurrence, ending);
	if (typeof limited === 'string') return { error: limited };
	return { reminder: { reminderContent: getContent(phrase.rest, found), reminderDate, recurrence: limited } };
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
	return getFormatter('en-GB', {
		timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
	}).format(date);
}

export function formatDay(date: Date, timezone: string) {
	return getFormatter('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatClock(date: Date, timezone: string) {
	return getFormatter('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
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
