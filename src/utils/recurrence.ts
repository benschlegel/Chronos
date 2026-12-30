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
// e.g. "every 2h"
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
const NTHS: Record<string, number> = { 'first': 1, '1st': 1, 'second': 2, '2nd': 2, 'third': 3, '3rd': 3, 'fourth': 4, '4th': 4, 'last': -1 };
const NTH_PATTERN = `(?:${ Object.keys(NTHS).join('|') })`;
const NTH_DAY_PATTERN = `(${ NTH_PATTERN })\\s+(${ DAY_PATTERN }|(?<=(?:first|1st|last)\\s+)day)`;
const EVERY_NTH_DAY_REGEX = new RegExp(`${ EVERY }${ NTH_DAY_PATTERN }\\s+(?:of|in)\\s+(?:the|a|each|every)\\s+month\\b`, 'i');
// e.g. "last friday of every month" or "every month on the last friday"
const NTH_DAY_REGEXES = [
	new RegExp(`(?:\\bon\\s+)?(?:\\bthe\\s+)?\\b${ NTH_DAY_PATTERN }\\s+(?:of|in)(?=\\s*$|\\s{2})`, 'i'),
	new RegExp(`\\bon\\s+(?:the\\s+)?${ NTH_DAY_PATTERN }\\b(?!\\s+of\\b)`, 'i'),
];
const ORDINAL_WORDS = [
	'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth',
	'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth',
];
const ORDINAL_WORD = `(?:(twenty|thirty)[\\s-])?\\b(${ ORDINAL_WORDS.join('|') }|thirtieth)`;
// e.g. "third of every month"
const ORDINAL_WORD_OF_REGEX = new RegExp(`\\b${ ORDINAL_WORD }(?=(?:\\s+and\\s+(?:the\\s+)?\\S+)?\\s+of(?:\\s*$|\\s{2}))`, 'gi');
// e.g. "every month on the third"
const ON_ORDINAL_WORD_REGEX = new RegExp(`(?<=\\bon\\s+the\\s+)${ ORDINAL_WORD }(?=\\s*$|\\s{2}|\\s+at\\b)`, 'gi');
// e.g. "5th and on the tenth"
const ANOTHER_ORDINAL_WORD_REGEX = new RegExp(`^\\s*(?:,|&|and\\b)\\s*(?:and\\s+)?(?:on\\s+)?the\\s+${ ORDINAL_WORD }(?=\\s*$|\\s{2}|\\s+at\\b)`, 'i');
const DAY_OF_MONTH_REGEX = /\b(?:on\s+)?(?:the\s+(\d{1,2})(?:st|nd|rd|th)\b(?:\s+of\b)?|(\d{1,2})(?:st|nd|rd|th)\s+of(?=\s*$|\s{2}))/i;

// "daily at 9am", not "weekly report"
const ADVERB_REGEX = /(?<!\b(?:the|a|an|my|our|your|this|next)\s+)\b(twice\s+|(?:two|three|four|\d+)\s+times\s+|(?:bi|semi)-?)?(hourly|daily|weekly|monthly|yearly|annually)(?=\s*[,.!]?\s*$|\s*,?\s+(?:at|on|from|starting|beginning|until|till?|for|except|but|in\s+the|\d|noon|midnight)(?:\b|\d))/i;
const ADVERB_UNITS: Record<string, RecurrenceUnit> = { hourly: 'hour', daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', annually: 'year' };

// e.g. "every week on monday and thursday"
const WEEK_DAYS_REGEX = new RegExp(`(?:\\bon\\s+)?\\b(${ DAY_PATTERN }(?:${ DAY_SEPARATOR }${ DAY_PATTERN })+)\\b`, 'i');
const WEEK_RANGE_REGEX = new RegExp(`(?:\\b(?:on|from)\\s+)?\\b${ DAY_RANGE }\\b`, 'i');

// unsupported phrases
const SECONDS_REGEX = /\b(?:every|each)\s+\d+\s*sec(?:ond)?s?\b/i;
const NTH_WEEKDAY_REGEX = new RegExp(`\\b(?:first|second|third|fourth|fifth|last|${ ORDINAL })\\s+(?:${ DAY_PATTERN }|day|weekday|workday|weekend)\\b`, 'i');
// e.g. "first and third monday"
const NTH_LIST_REGEX = new RegExp(`\\b${ NTH_PATTERN }\\s*(?:[,&]|and\\b|or\\b)|(?:[,&]|\\band|\\bor)\\s*(?:on\\s+)?(?:the\\s+)?(?:${ NTH_PATTERN }|${ DAY_PATTERN })\\b`, 'i');
// e.g. "last of every month"
const LAST_OF_REGEX = /\blast\s+of(?=\s*$|\s{2})/i;
const OF_MONTH_REGEX = /^\s*(?:of|in)\s+(?:the|a|each|every)\s+month\b/i;
const AND_A_HALF_REGEX = /^\s*and\s+a\s+half\b/i;
// e.g. "every monday or tuesday"
const OR_DAY_REGEX = new RegExp(`^\\s*,?\\s*or\\s+(?:(?:every|each|on)\\s+)?(?:${ DAY_PATTERN }|weekday|workday|weekend)s?\\b`, 'i');
// e.g. "except on sundays"
const EXCEPT_REGEX = new RegExp(`\\b(?:except|excluding|but|besides|without|apart\\s+from|other\\s+than)\\s+(?:(?:for|not|on|the)\\s+)*(?:${ DAY_PATTERN }|weekday|workday|weekend|holiday)s?\\b`, 'i');
const UNCLEAR_REGEXES = [
	new RegExp(`${ EVERY }(?:${ ORDINAL_WORD }|last)\\s+of\\b`, 'i'),
	new RegExp(`${ EVERY }${ NTH_PATTERN }\\s*(?:[,&]|and\\b|or\\b)`, 'i'),
	// e.g. "every 1.5h" or "every 1h30m"
	new RegExp(`${ EVERY }\\d[\\d.,]*(?:[hmdw]|${ UNIT_PATTERN })(?:\\b|\\d)`, 'i'),
	new RegExp(`${ EVERY }\\S+\\s+and\\s+a\\s+half\\b`, 'i'),
	new RegExp(`${ EVERY }\\S+\\s+${ UNIT_PATTERN }\\b`, 'i'),
	new RegExp(`${ EVERY }(?:first|third|fourth|fifth|last|few|couple|${ ORDINAL })\\s+(?:\\S+\\s+)?(?:${ UNIT_PATTERN }|${ DAY_PATTERN }|weekday|workday|weekend)\\b`, 'i'),
	new RegExp(`${ EVERY }(?:${ ORDINAL }|quarter|fortnight|jan(?:uary)?|feb(?:ruary)?|march|april|june|july|august|sept(?:ember)?|october|november|december)\\b`, 'i'),
];

export interface WallTime { year: number, month: number, day: number, hour: number, minute: number }

export type TimeOfDay = Pick<WallTime, 'hour' | 'minute'>;

export type RecurrenceRule = Pick<Recurrence, 'unit' | 'interval' | 'days' | 'nth' | 'times'>;

export interface RecurrencePhrase {
	rule: RecurrenceRule;
	rest: string;
	defaultTime?: { hour: number, minute: number };
	dayOfMonth?: number;
}

export function toWallTime(date: Date, timezone: string): WallTime {
	const local = new Date(date.getTime() + getTimezoneOffset(timezone, date) * 60_000);
	return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate(), hour: local.getUTCHours(), minute: local.getUTCMinutes() };
}

// skipped by dst, e.g. 2:30 -> 3:30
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

function getNthDay(year: number, month: number, { nth = 1, days }: RecurrenceRule) {
	const last = getDaysInMonth(year, month);
	if (!days) return last;
	const first = 1 + (days[0] - getWeekday({ year, month, day: 1, hour: 0, minute: 0 }) + 7) % 7;
	return nth > 0 ? first + (nth - 1) * 7 : first + Math.floor((last - first) / 7) * 7;
}

function parseInterval(text: string | undefined) {
	if (!text) return 1;
	return NUMBERS[text.toLowerCase()] ?? parseInt(text, 10);
}

function findDays(text: string) {
	const names = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
	const days = names.map(name => DAY_NAMES.findIndex(day => day.startsWith(name.slice(0, 3)))).filter(day => day >= 0);
	return [...new Set(days)].sort();
}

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

function parseNthDay(nth: string, day: string): Pick<RecurrencePhrase, 'dayOfMonth'> & Pick<Recurrence, 'nth' | 'days'> {
	const value = NTHS[nth.toLowerCase()];
	if (day.toLowerCase() !== 'day') return { nth: value, days: findDays(day) };
	return value > 0 ? { dayOfMonth: value } : { nth: value };
}

// e.g. "twenty-first" -> "21th"
function replaceOrdinalWord(_: string, tens: string | undefined, word: string) {
	const day = word.toLowerCase() === 'thirtieth' ? 30 : ORDINAL_WORDS.indexOf(word.toLowerCase()) + 1;
	return `${ day + (tens ? tens.toLowerCase() === 'twenty' ? 20 : 30 : 0) }th`;
}

const cut = (input: string, { index, 0: text }: RegExpExecArray) => `${ input.slice(0, index) } ${ input.slice(index + text.length) }`;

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
	} else if ((match = EVERY_NTH_DAY_REGEX.exec(input))) {
		const { dayOfMonth: day, ...nth } = parseNthDay(match[1], match[2]);
		rule = { unit: 'month', interval: 1, ...nth };
		dayOfMonth = day;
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
		// e.g. "twice daily"
		if (match[1]) return 'unclear-repeat';
		rule = { unit: ADVERB_UNITS[match[2].toLowerCase()], interval: 1 };
	} else if (SECONDS_REGEX.test(input)) {
		return 'too-often';
	} else {
		return UNCLEAR_REGEXES.some(regex => regex.test(input)) ? 'unclear-repeat' : undefined;
	}

	if (rule.interval < 1 || (rule.unit === 'minute' && rule.interval < MIN_REPEAT_MINUTES)) return 'too-often';
	// e.g. "every second monday of the month"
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
		const nthDay = !rule.nth && dayOfMonth === undefined && NTH_DAY_REGEXES.map(regex => regex.exec(rest)).find(Boolean);
		if (nthDay) {
			const { dayOfMonth: firstDay, ...nth } = parseNthDay(nthDay[1], nthDay[2]);
			Object.assign(rule, nth);
			dayOfMonth = firstDay;
			rest = cut(rest, nthDay);
		}
		if ((rule.nth || nthDay) && NTH_LIST_REGEX.test(rest)) return 'unclear-repeat';
		if (NTH_WEEKDAY_REGEX.test(rest) || LAST_OF_REGEX.test(rest)) return 'unclear-repeat';
		if (dayOfMonth === undefined && !rule.nth) {
			rest = rest.replace(ORDINAL_WORD_OF_REGEX, replaceOrdinalWord);
			// keeps "on the 5th check report on the second"
			if (!DAY_OF_MONTH_REGEX.test(rest)) rest = rest.replace(ON_ORDINAL_WORD_REGEX, replaceOrdinalWord);
		}
		const day = dayOfMonth === undefined && !rule.nth && DAY_OF_MONTH_REGEX.exec(rest);
		if (day) {
			if (ANOTHER_ORDINAL_WORD_REGEX.test(rest.slice(day.index + day[0].length))) return 'unclear-repeat';
			dayOfMonth = Number(day[1] ?? day[2]);
			rest = cut(rest, day);
		}
		if (dayOfMonth !== undefined) {
			const isValid = dayOfMonth >= 1 && dayOfMonth <= 31;
			// e.g. "on the 1st and 15th"
			if (!isValid || new RegExp(`\\b${ ORDINAL }\\b`, 'i').test(rest)) return 'unclear-repeat';
		}
	}

	// e.g. "every monday at 9 and every thursday at 10"
	if (findRecurrence(rest) !== undefined) return 'unclear-repeat';
	return { rule, rest, defaultTime, dayOfMonth };
}

// monday evening in New York is tuesday in Vienna
export function convertDays(rule: RecurrenceRule, from: string, to: string, date: Date): RecurrenceRule {
	if (!rule.days) return rule;
	const shift = getWeekday(toWallTime(date, to)) - getWeekday(toWallTime(date, from)) + 7;
	return { ...rule, days: rule.days.map(day => (day + shift) % 7).sort() };
}

type FoundDate = { wall: WallTime, hasDate: boolean, hasTime: boolean, dayTime?: number, date: Date };

export function getRecurrenceTime({ defaultTime }: RecurrencePhrase, found?: FoundDate) {
	if (found?.hasTime) return { hour: found.wall.hour, minute: found.wall.minute };
	// e.g. "every friday afternoon"
	if (found?.dayTime !== undefined) return { hour: found.dayTime, minute: 0 };
	return defaultTime ?? { hour: DEFAULT_HOUR, minute: 0 };
}

export function getFirstOccurrence(phrase: RecurrencePhrase, found: FoundDate | undefined, timezone: string, now: Date) {
	const { rule, dayOfMonth } = phrase;
	if (rule.unit === 'minute' || rule.unit === 'hour') {
		return found?.date ?? new Date(now.getTime() + rule.interval * (rule.unit === 'hour' ? 60 : 1) * 60_000);
	}

	const today = toWallTime(now, timezone);
	const start = { ...(found?.hasDate ? found.wall : today), ...getRecurrenceTime(phrase, found) };

	if (dayOfMonth || rule.nth) {
		for (let i = 0; ; i++) {
			const { year, month } = toWallTime(new Date(Date.UTC(start.year, start.month + i, 1, 12)), 'UTC');
			const day = dayOfMonth ?? getNthDay(year, month, rule);
			if (day > getDaysInMonth(year, month)) continue;
			const date = fromWallTime({ ...start, year, month, day }, timezone);
			if (date > now) return date;
		}
	}
	for (let i = 0; i < 8; i++) {
		const candidate = { ...start, day: start.day + i };
		const date = fromWallTime(candidate, timezone);
		if (date > now && (!rule.days || rule.days.includes(getWeekday(candidate)))) return date;
	}
	return fromWallTime(start, timezone);
}

export function getNextOccurrence(recurrence: Recurrence, after: Date) {
	const next = findNextOccurrence(recurrence, after);
	return recurrence.until && next > recurrence.until ? undefined : next;
}

function findNextOccurrence(recurrence: Recurrence, after: Date): Date {
	const { unit, interval, days, anchor, timezone, times } = recurrence;
	if (after < anchor) return anchor;
	if (times) {
		const dates = times.map(time => findNextOccurrence({ ...recurrence, times: undefined, time }, after).getTime());
		return new Date(Math.min(...dates));
	}

	if (unit === 'minute' || unit === 'hour') {
		const step = interval * (unit === 'hour' ? 60 : 1) * 60_000;
		return new Date(anchor.getTime() + (Math.floor((after.getTime() - anchor.getTime()) / step) + 1) * step);
	}

	const start = { ...toWallTime(anchor, timezone), ...recurrence.time };

	if (unit === 'week' && days) {
		// weeks start on monday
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
			// 31st becomes 30th in shorter months
			next.day = recurrence.nth ? getNthDay(next.year, next.month, recurrence) : Math.min(start.day, getDaysInMonth(next.year, next.month));
		}
		const date = fromWallTime(next, timezone);
		if (date > after) return date;
	}
}

// a week has the most different gaps, 7 days with 10 times each
const MAX_GAPS = 7 * 10;

// by clock time, so changing clocks don't matter
export function getShortestGap(recurrence: Recurrence) {
	const { year, month, day, hour, minute } = toWallTime(recurrence.anchor, recurrence.timezone);
	const rule: Recurrence = { ...recurrence, timezone: 'UTC', anchor: new Date(Date.UTC(year, month, day, hour, minute)) };
	let shortest = Infinity;
	let date = rule.anchor;
	for (let i = 0; i < MAX_GAPS; i++) {
		const next = findNextOccurrence(rule, date);
		shortest = Math.min(shortest, next.getTime() - date.getTime());
		date = next;
	}
	return shortest;
}

export function formatRecurrence({ until, timezone, ...rule }: RecurrenceRule & Partial<Pick<Recurrence, 'until' | 'timezone'>>) {
	if (!until || !timezone) return formatRule(rule);
	const { hour, minute } = toWallTime(until, timezone);
	const isEndOfDay = hour === 23 && minute === 59;
	return `${ formatRule(rule) } until ${ isEndOfDay ? formatDay(until, timezone) : formatInTimezone(until, timezone) }`;
}

const formatDayName = (day: number) => DAY_NAMES[day][0].toUpperCase() + DAY_NAMES[day].slice(1);
const formatList = (items: string[]) => items.length > 1 ? `${ items.slice(0, -1).join(', ') } and ${ items.at(-1) }` : items[0];

function formatRule({ times, ...rule }: RecurrenceRule) {
	const text = formatDays(rule);
	return times ? `${ text } at ${ formatList(times.map(time => [time.hour, time.minute].map(part => String(part).padStart(2, '0')).join(':'))) }` : text;
}

function formatDays({ unit, interval, days, nth }: RecurrenceRule): string {
	if (nth) {
		const name = Object.keys(NTHS).find(key => NTHS[key] === nth);
		return `${ formatDays({ unit, interval }) } on the ${ name } ${ days ? formatDayName(days[0]) : 'day' }`;
	}
	if (days) {
		const key = days.join();
		if (interval === 1 && key === WEEKDAYS.join()) return 'every weekday';
		if (interval === 1 && key === WEEKEND.join()) return 'every weekend';
		return `every ${ interval === 1 ? '' : `${ interval } ` }${ formatList(days.map(formatDayName)) }`;
	}
	return interval === 1 ? `every ${ unit }` : `every ${ interval } ${ unit }s`;
}
