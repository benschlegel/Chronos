import { Recurrence, RecurrenceUnit } from './DBTypes';
import { formatDay, formatInTimezone, getTimezoneOffset } from './time';

export const MIN_REPEAT_MINUTES = 15;
const DEFAULT_HOUR = 9;
const DAY_MS = 24 * 60 * 60 * 1000;

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];
export const DAY_TIMES: Record<string, number> = { morning: 8, afternoon: 15, evening: 19, night: 22 };
export const NUMBERS: Record<string, number> = {
	other: 2, second: 2, third: 3, fourth: 4, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30,
};

const EVERY = '\\b(?:every|each)\\s+';
const ORDINAL = '\\d{1,3}(?:st|nd|rd|th)';
const NUMBER_PATTERN = `(\\d{1,3}(?:st|nd|rd|th)?|${ Object.keys(NUMBERS).join('|') })`;
const UNIT_PATTERN = '(min(?:ute)?|h(?:ou)?r|day|week|month|year)s?';
// e.g. "every 2h" or "every 90min"
const SHORT_UNIT_REGEX = new RegExp(`${ EVERY }(\\d{1,3})(?:([hmdw])|${ UNIT_PATTERN })\\b`, 'i');
const SHORT_UNITS: Record<string, RecurrenceUnit> = { h: 'hour', m: 'minute', d: 'day', w: 'week' };
const DAY_PATTERN = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:days?)?';
const DAY_SEPARATOR = '(?:\\s*(?:,|/|&|\\band\\b))+\\s*(?:(?:every|each|on)\\s+)?';
const DAY_RANGE = `(${ DAY_PATTERN })\\s*(?:-|–|\\bto\\b|\\bthrough\\b)\\s*(${ DAY_PATTERN })`;

const UNIT_REGEX = new RegExp(`${ EVERY }(?:${ NUMBER_PATTERN }\\s+|single\\s+)?${ UNIT_PATTERN }\\b`, 'i');
const DAYS_REGEX = new RegExp(`${ EVERY }(?:${ NUMBER_PATTERN }\\s+)?(${ DAY_PATTERN }(?:${ DAY_SEPARATOR }${ DAY_PATTERN })*)\\b`, 'i');
const DAY_RANGE_REGEX = new RegExp(`${ EVERY }${ DAY_RANGE }\\b`, 'i');
const GROUP_REGEX = /\b(?:every|each)\s+(weekday|workday|weekend)s?\b/i;
const TIME_OF_DAY_REGEX = /\b(?:every|each)\s+(morning|afternoon|evening|night)\b/i;
const NTH_OF_MONTH_REGEX = /\b(?:every|each)\s+(\d{1,2})(?:st|nd|rd|th)\s+(?:day\s+)?of\s+(?:(?:the|each|every)\s+)?month\b/i;
const DAY_OF_MONTH_REGEX = /\b(?:on\s+)?(?:the\s+(\d{1,2})(?:st|nd|rd|th)\b(?:\s+of\b)?|(\d{1,2})(?:st|nd|rd|th)\s+of(?=\s*$|\s{2}))/i;

// "daily at 9am" repeats, but "weekly report tomorrow" and "join the daily at 9am" don't
const ADVERB_REGEX = /(?<!\b(?:the|a|an|my|our|your|this|next)\s+)\b(twice\s+|(?:two|three|four|\d+)\s+times\s+|(?:bi|semi)-?)?(hourly|daily|weekly|monthly|yearly|annually)(?=\s*[,.!]?\s*$|\s*,?\s+(?:at|on|from|starting|beginning|until|till?|for|except|but|in\s+the|\d|noon|midnight)(?:\b|\d))/i;
const ADVERB_UNITS: Record<string, RecurrenceUnit> = { hourly: 'hour', daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', annually: 'year' };

// Several days in addition to "every week" (e.g. "every week on monday and thursday")
const WEEK_DAYS_REGEX = new RegExp(`(?:\\bon\\s+)?\\b(${ DAY_PATTERN }(?:${ DAY_SEPARATOR }${ DAY_PATTERN })+)\\b`, 'i');
const WEEK_RANGE_REGEX = new RegExp(`(?:\\b(?:on|from)\\s+)?\\b${ DAY_RANGE }\\b`, 'i');

// Phrases that look like a recurrence, but aren't supported. Creating a one-time reminder instead would go unnoticed.
const SECONDS_REGEX = /\b(?:every|each)\s+\d+\s*sec(?:ond)?s?\b/i;
const NTH_WEEKDAY_REGEX = new RegExp(`\\b(?:first|second|third|fourth|fifth|last|${ ORDINAL })\\s+(?:${ DAY_PATTERN }|day|weekday|workday|weekend)\\b`, 'i');
const OF_MONTH_REGEX = /^\s*(?:of|in)\s+(?:the|a|each|every)\s+month\b/i;
const AND_A_HALF_REGEX = /^\s*and\s+a\s+half\b/i;
// e.g. "every monday or tuesday"
const OR_DAY_REGEX = new RegExp(`^\\s*,?\\s*or\\s+(?:(?:every|each|on)\\s+)?(?:${ DAY_PATTERN }|weekday|workday|weekend)s?\\b`, 'i');
// e.g. "every day at 9 except on sundays"
const EXCEPT_REGEX = new RegExp(`\\b(?:except|excluding|but|besides|without|apart\\s+from|other\\s+than)\\s+(?:(?:for|not|on|the)\\s+)*(?:${ DAY_PATTERN }|weekday|workday|weekend|holiday)s?\\b`, 'i');
const UNCLEAR_REGEXES = [
	// e.g. "every 1.5h", "every 1h30m" or "every two and a half hours"
	new RegExp(`${ EVERY }\\d[\\d.,]*(?:[hmdw]|${ UNIT_PATTERN })(?:\\b|\\d)`, 'i'),
	new RegExp(`${ EVERY }\\S+\\s+and\\s+a\\s+half\\b`, 'i'),
	new RegExp(`${ EVERY }\\S+\\s+${ UNIT_PATTERN }\\b`, 'i'),
	new RegExp(`${ EVERY }(?:first|third|fourth|fifth|last|few|couple|${ ORDINAL })\\s+(?:\\S+\\s+)?(?:${ UNIT_PATTERN }|${ DAY_PATTERN }|weekday|workday|weekend)\\b`, 'i'),
	new RegExp(`${ EVERY }(?:${ ORDINAL }|quarter|fortnight|jan(?:uary)?|feb(?:ruary)?|march|april|june|july|august|sept(?:ember)?|october|november|december)\\b`, 'i'),
];

/** A date and time as displayed on a clock, without being tied to a timezone */
export interface WallTime { year: number, month: number, day: number, hour: number, minute: number }

export type RecurrenceRule = Pick<Recurrence, 'unit' | 'interval' | 'days'>;

export interface RecurrencePhrase {
	rule: RecurrenceRule;
	// Input without the part describing the recurrence
	rest: string;
	// Used if the rest doesn't contain a time
	defaultTime?: { hour: number, minute: number };
	dayOfMonth?: number;
}

export function toWallTime(date: Date, timezone: string): WallTime {
	const local = new Date(date.getTime() + getTimezoneOffset(timezone, date) * 60_000);
	return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate(), hour: local.getUTCHours(), minute: local.getUTCMinutes() };
}

/**
 * Values may overflow (e.g. day 32), just like for the Date constructor.
 * Times that are skipped if the clocks change are moved forward (2:30 -> 3:30), the first one is used if they exist twice.
 */
export function fromWallTime({ year, month, day, hour, minute }: WallTime, timezone: string) {
	const utc = Date.UTC(year, month, day, hour, minute);
	const [before, after] = [-DAY_MS, DAY_MS].map(distance => {
		const offset = getTimezoneOffset(timezone, new Date(utc + distance));
		const date = new Date(utc - offset * 60_000);
		return { date, exists: getTimezoneOffset(timezone, date) === offset };
	});
	return !before.exists && after.exists ? after.date : before.date;
}

const getWeekday = ({ year, month, day }: WallTime) => new Date(Date.UTC(year, month, day)).getUTCDay();
const getDaysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

function parseInterval(text: string | undefined) {
	if (!text) return 1;
	// Also handles "2nd"
	return NUMBERS[text.toLowerCase()] ?? parseInt(text, 10);
}

function findDays(text: string) {
	const names = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
	const days = names.map(name => DAY_NAMES.findIndex(day => day.startsWith(name.slice(0, 3)))).filter(day => day >= 0);
	return [...new Set(days)].sort();
}

/** All days between two days, including both */
function findDayRange(from: string, to: string) {
	const [first] = findDays(from);
	const [last] = findDays(to);
	return Array.from({ length: (last - first + 7) % 7 + 1 }, (_, i) => (first + i) % 7).sort();
}

function parseUnit(text: string): RecurrenceUnit {
	const unit = text.toLowerCase();
	if (unit.startsWith('mi')) return 'minute';
	return unit.startsWith('h') ? 'hour' : unit as RecurrenceUnit;
}

const cut = (input: string, { index, 0: text }: RegExpExecArray) => `${ input.slice(0, index) } ${ input.slice(index + text.length) }`;

/**
 * Finds phrases like "every monday", "every 2 weeks" or "every weekday" in a text
 * @returns undefined if there is no such phrase, 'unclear-repeat' if there is one that isn't supported
 */
export function findRecurrence(input: string): RecurrencePhrase | 'too-often' | 'unclear-repeat' | undefined {
	let match: RegExpExecArray | null;
	let rule: RecurrenceRule;
	let defaultTime: RecurrencePhrase['defaultTime'];
	let dayOfMonth: number | undefined;

	if ((match = TIME_OF_DAY_REGEX.exec(input))) {
		rule = { unit: 'day', interval: 1 };
		defaultTime = { hour: DAY_TIMES[match[1].toLowerCase()], minute: 0 };
	} else if ((match = GROUP_REGEX.exec(input))) {
		rule = { unit: 'week', interval: 1, days: match[1].toLowerCase() === 'weekend' ? WEEKEND : WEEKDAYS };
	} else if ((match = NTH_OF_MONTH_REGEX.exec(input))) {
		rule = { unit: 'month', interval: 1 };
		dayOfMonth = Number(match[1]);
	} else if ((match = UNIT_REGEX.exec(input))) {
		rule = { unit: parseUnit(match[2]), interval: parseInterval(match[1]) };
	} else if ((match = SHORT_UNIT_REGEX.exec(input))) {
		rule = { unit: match[2] ? SHORT_UNITS[match[2].toLowerCase()] : parseUnit(match[3]), interval: Number(match[1]) };
	} else if ((match = DAY_RANGE_REGEX.exec(input))) {
		rule = { unit: 'week', interval: 1, days: findDayRange(match[1], match[2]) };
	} else if ((match = DAYS_REGEX.exec(input))) {
		rule = { unit: 'week', interval: parseInterval(match[1]), days: findDays(match[2]) };
	} else if ((match = ADVERB_REGEX.exec(input))) {
		// e.g. "twice daily" or "bi-weekly"
		if (match[1]) return 'unclear-repeat';
		rule = { unit: ADVERB_UNITS[match[2].toLowerCase()], interval: 1 };
	} else if (SECONDS_REGEX.test(input)) {
		return 'too-often';
	} else {
		return UNCLEAR_REGEXES.some(regex => regex.test(input)) ? 'unclear-repeat' : undefined;
	}

	if (rule.interval < 1 || (rule.unit === 'minute' && rule.interval < MIN_REPEAT_MINUTES)) return 'too-often';
	// e.g. "every second monday of the month" or "every hour and a half"
	const following = input.slice(match.index + match[0].length);
	if (OF_MONTH_REGEX.test(following) || AND_A_HALF_REGEX.test(following) || OR_DAY_REGEX.test(following) || EXCEPT_REGEX.test(following)) return 'unclear-repeat';

	let rest = cut(input, match);

	if (rule.unit === 'week' && !rule.days) {
		const range = WEEK_RANGE_REGEX.exec(rest);
		const list = WEEK_DAYS_REGEX.exec(rest);
		if (range) {
			rule.days = findDayRange(range[1], range[2]);
			rest = cut(rest, range);
		} else if (list) {
			rule.days = findDays(list[1]);
			rest = cut(rest, list);
		}
	}

	if (rule.unit === 'month') {
		// e.g. "last friday of every month"
		if (NTH_WEEKDAY_REGEX.test(rest)) return 'unclear-repeat';
		const day = dayOfMonth === undefined && DAY_OF_MONTH_REGEX.exec(rest);
		if (day) {
			dayOfMonth = Number(day[1] ?? day[2]);
			rest = cut(rest, day);
		}
		if (dayOfMonth !== undefined) {
			const isValid = dayOfMonth >= 1 && dayOfMonth <= 31;
			// e.g. "on the 1st and 15th of every month"
			if (!isValid || new RegExp(`\\b${ ORDINAL }\\b`, 'i').test(rest)) return 'unclear-repeat';
		}
	}

	// e.g. "every monday at 9 and every thursday at 10"
	if (findRecurrence(rest) !== undefined) return 'unclear-repeat';
	return { rule, rest, defaultTime, dayOfMonth };
}

/**
 * Moves the days of a rule that was written in another timezone.
 * Monday evening in New York is already tuesday in Europe.
 */
export function convertDays(rule: RecurrenceRule, from: string, to: string, date: Date): RecurrenceRule {
	if (!rule.days) return rule;
	const shift = getWeekday(toWallTime(date, to)) - getWeekday(toWallTime(date, from)) + 7;
	return { ...rule, days: rule.days.map(day => (day + shift) % 7).sort() };
}

type FoundDate = { wall: WallTime, hasDate: boolean, hasTime: boolean, dayTime?: number, date: Date };

/**
 * Returns the clock time of a recurring reminder
 */
export function getRecurrenceTime({ defaultTime }: RecurrencePhrase, found?: FoundDate) {
	if (found?.hasTime) return { hour: found.wall.hour, minute: found.wall.minute };
	// e.g. "every friday afternoon"
	if (found?.dayTime !== undefined) return { hour: found.dayTime, minute: 0 };
	return defaultTime ?? { hour: DEFAULT_HOUR, minute: 0 };
}

/**
 * Calculates when a recurring reminder is due for the first time
 * @param found date that was found in the rest of the phrase
 */
export function getFirstOccurrence(phrase: RecurrencePhrase, found: FoundDate | undefined, timezone: string, now: Date) {
	const { rule, dayOfMonth } = phrase;
	if (rule.unit === 'minute' || rule.unit === 'hour') {
		return found?.date ?? new Date(now.getTime() + rule.interval * (rule.unit === 'hour' ? 60 : 1) * 60_000);
	}

	const today = toWallTime(now, timezone);
	const start = { ...(found?.hasDate ? found.wall : today), ...getRecurrenceTime(phrase, found) };

	if (dayOfMonth) {
		for (let i = 0; ; i++) {
			const { year, month } = toWallTime(new Date(Date.UTC(start.year, start.month + i, 1, 12)), 'UTC');
			if (dayOfMonth > getDaysInMonth(year, month)) continue;
			const date = fromWallTime({ ...start, year, month, day: dayOfMonth }, timezone);
			if (date > now) return date;
		}
	}
	// The first matching day, starting today or at the provided date
	for (let i = 0; i < 8; i++) {
		const candidate = { ...start, day: start.day + i };
		const date = fromWallTime(candidate, timezone);
		if (date > now && (!rule.days || rule.days.includes(getWeekday(candidate)))) return date;
	}
	// Only happens for dates in the past
	return fromWallTime(start, timezone);
}

/**
 * Calculates the next time a recurring reminder is due
 * @returns undefined if it doesn't repeat anymore
 */
export function getNextOccurrence(recurrence: Recurrence, after: Date) {
	const next = findNextOccurrence(recurrence, after);
	return recurrence.until && next > recurrence.until ? undefined : next;
}

/**
 * Ignores when the reminder ends.
 * Uses the clock time of the timezone, so "9am" stays "9am" if the clocks change.
 */
function findNextOccurrence(recurrence: Recurrence, after: Date): Date {
	const { unit, interval, days, anchor, timezone } = recurrence;
	if (after < anchor) return anchor;

	if (unit === 'minute' || unit === 'hour') {
		const step = interval * (unit === 'hour' ? 60 : 1) * 60_000;
		return new Date(anchor.getTime() + (Math.floor((after.getTime() - anchor.getTime()) / step) + 1) * step);
	}

	const start = { ...toWallTime(anchor, timezone), ...recurrence.time };

	if (unit === 'week' && days) {
		// Weeks start on monday
		const mondayOffset = (getWeekday(start) + 6) % 7;
		const daysPassed = Math.max(0, Math.floor((after.getTime() - anchor.getTime()) / DAY_MS) - 1);
		for (let i = daysPassed; ; i++) {
			const candidate = { ...start, day: start.day + i };
			const week = Math.floor((i + mondayOffset) / 7);
			if (week % interval !== 0 || !days.includes(getWeekday(candidate))) continue;
			const date = fromWallTime(candidate, timezone);
			if (date > after) return date;
		}
	}

	const approximateDays = { day: 1, week: 7, month: 31, year: 366 }[unit] * interval;
	const skipped = Math.max(0, Math.floor((after.getTime() - anchor.getTime()) / (approximateDays * DAY_MS)) - 1);
	for (let i = skipped; ; i++) {
		const next = { ...start };
		if (unit === 'day' || unit === 'week') {
			next.day += i * interval * (unit === 'week' ? 7 : 1);
		} else {
			const months = start.month + i * interval * (unit === 'year' ? 12 : 1);
			next.year += Math.floor(months / 12);
			next.month = months % 12;
			// e.g. the 31st becomes the 30th in shorter months
			next.day = Math.min(start.day, getDaysInMonth(next.year, next.month));
		}
		const date = fromWallTime(next, timezone);
		if (date > after) return date;
	}
}

/**
 * Describes a recurrence. The result can be parsed again.
 */
export function formatRecurrence({ until, timezone, ...rule }: RecurrenceRule & Partial<Pick<Recurrence, 'until' | 'timezone'>>) {
	if (!until || !timezone) return formatRule(rule);
	const { hour, minute } = toWallTime(until, timezone);
	const isEndOfDay = hour === 23 && minute === 59;
	return `${ formatRule(rule) } until ${ isEndOfDay ? formatDay(until, timezone) : formatInTimezone(until, timezone) }`;
}

function formatRule({ unit, interval, days }: RecurrenceRule) {
	if (days) {
		const key = days.join();
		if (interval === 1 && key === WEEKDAYS.join()) return 'every weekday';
		if (interval === 1 && key === WEEKEND.join()) return 'every weekend';
		const names = days.map(day => DAY_NAMES[day][0].toUpperCase() + DAY_NAMES[day].slice(1));
		const list = names.length > 1 ? `${ names.slice(0, -1).join(', ') } and ${ names.at(-1) }` : names[0];
		return `every ${ interval === 1 ? '' : `${ interval } ` }${ list }`;
	}
	return interval === 1 ? `every ${ unit }` : `every ${ interval } ${ unit }s`;
}
