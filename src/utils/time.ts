import * as chrono from 'chrono-node';
import { DEFAULT_REMINDER_CONTENT, MAX_REMINDER_LENGTH } from './constants';
import { ParsedReminder, Recurrence, RecurrenceUnit } from './DBTypes';
import { truncate } from './functions';
import { convertDays, DAY_TIMES, findRecurrence, fromWallTime, getFirstOccurrence, getNextOccurrence, getRecurrenceTime, MIN_REPEAT_MINUTES, NUMBERS, RecurrencePhrase, TimeOfDay, toWallTime, WallTime } from './recurrence';

export type ParseError = 'no-date' | 'past' | 'too-often' | 'unclear-end' | 'ends-early' | 'unclear-repeat' | 'unclear-time';
export type ParseResult = { reminder: ParsedReminder, error?: undefined } | { reminder?: undefined, error: ParseError };

const AMOUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|half\\s+an)';
// e.g. "for 10 minutes"
const DURATION_REGEX = new RegExp(`\\bfor\\s+(?:\\d+h\\d+(?:m(?:in)?)?|${ AMOUNT }\\s*(?:sec(?:ond)?|min(?:ute)?|h(?:ou)?r)s?)\\b`, 'gi');
// e.g. "2h45", not "at 14h30"
const SHORT_DURATION_REGEX = /(?<!\bat\s+)(?<![\w.,:])\d{1,3}h[0-5]?\d(?![\w:]|[.,]\d)/gi;
const PREFIXED_SHORT_DURATION_REGEX = new RegExp(`(?<=\\b(?:in|within)\\s+)${ SHORT_DURATION_REGEX.source }`, 'gi');
// e.g. "for 2 weeks"
const END_AFTER_REGEX = new RegExp(`\\bfor\\s+(?:the\\s+next\\s+)?(${ AMOUNT })\\s+(day|week|month|year)s?\\b`, 'i');
const UNTIL_REGEX = /(?:\b(?:until|till?)|'till?)\s+(?:the\s+)?(end\s+of\s+(?:the\s+|this\s+)?)?/gi;
// e.g. "end of next month"
const END_OF_UNIT_REGEX = /^(next\s+)?(day|week|month|year)\b/i;
// e.g. "night", not "morning of 24 march"
const DAY_TIME_REGEX = /^(?:morning|afternoon|evening|night)\b(?!\s+of\b)/i;
const HAS_DAY_TIME_REGEX = /\b(?:morning|afternoon|evening|night)\b/i;
const IN_THE_REGEX = /(?:^|\s)(?:in|during)\s+the\s*$/i;
// e.g. "at night"
const BEFORE_DAY_TIME_REGEX = /(?:\b(?:at|by|during|until|till?)\s+|\s{2,})$/i;
// e.g. "book a table for 8pm"
const BEFORE_TEXT_REGEX = /\b(?:for|until|till?|before|after|to|than|since|about|of|the|an?|and|or)\s*$/i;
const BEFORE_TEXT_DATE_REGEX = /\b(?:from|by)\s*$/i;
const BEFORE_TIME_REGEX = /(?:\b(?:at|by|from)|@)\s*$/i;
const STARTS_WITH_PREPOSITION_REGEX = /^(?:at|from)\s+/i;
// "at 6", not "at 3 shops"
const BARE_HOUR_REGEX = /^\d{1,2}$/;
const AFTER_BARE_HOUR_REGEX = /^\s*(?:$|[,.;!?)]|(?:with|in|for|and|at|on|to|because)\b)/i;
// e.g. "tomorrow, call mom"
const LEADING_PUNCTUATION_REGEX = /^(?:[,;]|[:–-](?=\s))\s*/;
const ONLY_PUNCTUATION_REGEX = /^[\s,.;!?)]*$/;
// e.g. "<t:1798800000:F>"
const TIMESTAMP_REGEX = /<t:(\d{1,10})(?::[a-z])?>/gi;
const STARTS_WITH_TIMESTAMP_REGEX = new RegExp(`^${ TIMESTAMP_REGEX.source }`, 'i');
const TIME_PATTERN = '(?:\\d{1,2}(?::\\d{2})?(?:\\s*[ap]m)?|noon|midnight)';
// e.g. "at 9am and 9pm"
const TIMES_REGEX = new RegExp(`(?<![\\w:.])(at\\s+|@\\s*)?(${ TIME_PATTERN })((?:(?:\\s*[,&]\\s*(?:and\\s+)?|\\s+and\\s+)(?:at\\s+)?${ TIME_PATTERN })+)(?![\\w:])`, 'i');
const EXACT_TIME_PATTERN = '(?:\\d{1,2}(?::\\d{2}(?:\\s*[ap]m)?|\\s*[ap]m)|noon|midnight)\\b';
const BETWEEN_TIMES_REGEX = new RegExp(`\\bbetween\\s+${ TIME_PATTERN }\\s*(?:and|to|-|–)\\s*${ EXACT_TIME_PATTERN }`, 'gi');
// e.g. "and 9pm"
const ANOTHER_TIME_REGEX = new RegExp(`^\\s*(?:,|&|and\\b)\\s*(?:and\\s+)?(?:at\\s+)?(?:${ EXACT_TIME_PATTERN }|\\d{1,2}\\s*$)`, 'i');
const MAX_TIMES = 10;

// month/day instead of day/month
const MONTH_FIRST_TIMEZONES = /^(?:US\/|(?:EST|MST|HST|EST5EDT|CST6CDT|MST7MDT|PST8PDT|Navajo|Asia\/Manila)$|Pacific\/(?:Honolulu|Guam|Johnston|Midway|Pago_Pago|Saipan|Samoa|Wake)$|America\/(?:Adak|Anchorage|Atka|Boise|Chicago|Denver|Detroit|Fort_Wayne|Indiana|Juneau|Kentucky|Knox_IN|Los_Angeles|Louisville|Menominee|Metlakatla|New_York|Nome|North_Dakota|Phoenix|Puerto_Rico|Shiprock|Sitka|St_Thomas|Yakutat))/i;
const DOTTED_DATE_REGEX = /(?<![\w.])\d{1,2}\.\d{1,2}\.(\d{4}|\d{2})(?!\.?\d)/g;
const MAX_YEARS_AHEAD = 10;

const MAX_FORMATTERS = 200;
const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(locale: string, options: Intl.DateTimeFormatOptions) {
	const key = `${ locale }:${ JSON.stringify(options) }`;
	let formatter = formatters.get(key);
	if (!formatter) {
		if (formatters.size >= MAX_FORMATTERS) formatters.delete(formatters.keys().next().value!);
		formatter = new Intl.DateTimeFormat(locale, options);
		formatters.set(key, formatter);
	}
	return formatter;
}

export function isValidTimezone(timezone: string) {
	try {
		Intl.DateTimeFormat('en-GB', { timeZone: timezone });
		return true;
	} catch {
		return false;
	}
}

export function getTimezoneOffset(timezone: string, date: Date) {
	const name = /^[+-]/.test(timezone) ? `GMT${ timezone }` : getFormatter('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
		.formatToParts(date)
		.find(part => part.type === 'timeZoneName')?.value ?? 'GMT';
	const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
	if (!match) return 0;
	const minutes = Number(match[2]) * 60 + Number(match[3]);
	return match[1] === '-' ? -minutes : minutes;
}

// e.g. -300 -> "-05:00"
function formatOffset(offset: number) {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${ offset < 0 ? '-' : '+' }${ pad(Math.floor(Math.abs(offset) / 60)) }:${ pad(Math.abs(offset) % 60) }`;
}

// day/month, but "march 24" is still a day
function createDayFirstParser() {
	const options = chrono.en.configuration.createCasualConfiguration();
	const { parsers } = chrono.en.configuration.createCasualConfiguration(true);
	options.parsers = options.parsers.map((parser, i) => 'groupNumberDay' in parser ? parsers[i] : parser);
	return new chrono.Chrono(options);
}
const dayFirstParser = createDayFirstParser();

function parseWithOffset(input: string, now: Date, offset: number, timezone: string) {
	const currentYear = now.getUTCFullYear() % 100;
	let hasDottedDate = false;
	const text = input.replace(DOTTED_DATE_REGEX, (date: string, year: string) => {
		// probably a version, e.g. "1.2.10"
		if (year.length === 2 && (Number(year) < currentYear || Number(year) > currentYear + MAX_YEARS_AHEAD)) return date;
		hasDottedDate = true;
		return date.replaceAll('.', '/');
	});
	const parser = MONTH_FIRST_TIMEZONES.test(timezone) && !hasDottedDate ? chrono.en.casual : dayFirstParser;
	return parser.parse(text, { instant: now, timezone: offset }, { forwardDate: true })[0];
}

// replaced by underscores to keep positions
const hide = (input: string, regex: RegExp) => input.replace(regex, text => '_'.repeat(text.length));

function hideDayTimes(input: string, now: Date, offset: number, timezone: string, isDate: boolean) {
	let text = input;
	while (HAS_DAY_TIME_REGEX.test(text)) {
		const result = parseWithOffset(text, now, offset, timezone);
		const [word] = DAY_TIME_REGEX.exec(result?.text ?? '') ?? [];
		if (!word) return text;
		const before = text.slice(0, result.index);
		const isOnlyDate = result.text.length === text.trim().length;
		if (isOnlyDate || (isDate && !before) || IN_THE_REGEX.test(before) || BEFORE_DAY_TIME_REGEX.test(before)) return text;
		text = before + '_'.repeat(word.length) + text.slice(result.index + word.length);
	}
	return text;
}

// e.g. "2h45" -> "2h45m"
function expandDurations(input: string, regex: RegExp) {
	const ends = [...input.matchAll(regex)].map(match => match.index + match[0].length);
	return {
		expanded: input.replace(regex, '$&m'),
		toOriginal: (position: number) => position - ends.filter((end, i) => end + i < position).length,
	};
}

function findDate(input: string, timezone: string, now: Date, isDate = false) {
	const offsetNow = getTimezoneOffset(timezone, now);
	const visible = hideDayTimes(input, now, offsetNow, timezone, isDate);
	let { expanded, toOriginal } = expandDurations(visible, PREFIXED_SHORT_DURATION_REGEX);
	let result = parseWithOffset(expanded, now, offsetNow, timezone);
	if (!result) {
		({ expanded, toOriginal } = expandDurations(visible, SHORT_DURATION_REGEX));
		if (expanded !== visible) result = parseWithOffset(expanded, now, offsetNow, timezone);
	}
	if (!result) return undefined;

	let date = result.date();
	if (Number.isNaN(date.getTime())) return undefined;

	// dst correction, not for durations
	const offsetThen = getTimezoneOffset(timezone, date);
	if (offsetThen !== offsetNow) {
		const shifted = parseWithOffset(expanded, now, offsetNow + 60, timezone)?.date();
		const isWallClockTime = shifted?.getTime() !== date.getTime();
		if (isWallClockTime) {
			const corrected = new Date(date.getTime() + (offsetNow - offsetThen) * 60_000);
			// skipped by dst, e.g. 2:30 -> 3:30
			const exists = getTimezoneOffset(timezone, corrected) === offsetThen;
			date = exists || corrected > date ? corrected : date;
		}
	}

	const { start } = result;
	const wall: WallTime = { year: start.get('year')!, month: start.get('month')! - 1, day: start.get('day')!, hour: start.get('hour')!, minute: start.get('minute') ?? 0 };
	const hasTime = start.isCertain('hour');
	const hasDay = start.isCertain('day');
	const dayTime = /\b(morning|afternoon|evening|night)\b/i.exec(result.text)?.[1].toLowerCase();
	if (dayTime === 'morning' && !hasTime) {
		wall.hour = DAY_TIMES.morning;
		date = fromWallTime(wall, timezone);
	}
	const offset = start.isCertain('timezoneOffset') ? start.get('timezoneOffset')! : offsetNow;
	const index = toOriginal(result.index);
	const current = toWallTime(now, timezone);
	const isFixed = start.isCertain('timezoneOffset') || (!hasTime && wall.hour === current.hour && wall.minute === current.minute);
	return {
		date,
		isFixed,
		index,
		text: input.slice(index, toOriginal(result.index + result.text.length)),
		wall,
		hasTime,
		hasDay,
		hasWeekday: start.isCertain('weekday'),
		dayTime: dayTime ? DAY_TIMES[dayTime] : undefined,
		// e.g. "in 2 hours"
		isDuration: start.tags().has('result/relativeDateAndTime'),
		// e.g. "9am EST"
		timezone: offset !== offsetNow ? formatOffset(offset) : undefined,
		hasDate: hasDay || start.isCertain('weekday') || start.isCertain('month'),
	};
}

type FoundDate = NonNullable<ReturnType<typeof findDate>>;

// e.g. "friday game night at 8pm"
function findOtherHalf(input: string, first: FoundDate, timezone: string, now: Date) {
	const isDay = first.hasDate && !first.hasTime;
	if (!isDay && (first.hasDate || !first.hasTime)) return undefined;

	let position = first.index + first.text.length;
	while (position < input.length) {
		const found = findDate(input.slice(position), timezone, now);
		if (!found?.text) return undefined;
		const index = position + found.index;
		const { text } = found;
		position = index + text.length;

		const before = input.slice(0, index);
		const after = input.slice(position);
		const isLast = ONLY_PUNCTUATION_REGEX.test(after);
		const time = (isDay ? text : first.text).replace(STARTS_WITH_PREPOSITION_REGEX, '');
		let combined: string | undefined;
		if (!isDay) {
			const isDate = found.hasDate && !found.hasTime && isLast && !BEFORE_TEXT_REGEX.test(before) && !BEFORE_TEXT_DATE_REGEX.test(before);
			if (isDate) combined = `${ text } at ${ time }`;
		} else if (found.hasTime && !found.hasDate) {
			const hasPreposition = time !== text || BEFORE_TIME_REGEX.test(before);
			const isTime = BARE_HOUR_REGEX.test(time) ? AFTER_BARE_HOUR_REGEX.test(after) : hasPreposition || (isLast && !BEFORE_TEXT_REGEX.test(before));
			if (isTime) combined = `${ first.text } at ${ time }`;
		} else if (DAY_TIME_REGEX.test(text) && first.dayTime === undefined && (IN_THE_REGEX.test(before) || BEFORE_TIME_REGEX.test(before))) {
			combined = `${ first.text } ${ text }`;
		}

		const result = combined && findDate(combined, timezone, now, true);
		if (!result || result.index !== 0 || result.text.length !== combined!.length) continue;
		if (!isDay && result.date <= now) continue;
		return { ...result, part: { index, text } };
	}
	return undefined;
}

const readTimestamp = (seconds: string) => new Date(Number(seconds) * 1000);

// other dates only count if the timestamp is part of the text, e.g. "prepare for <t:1798800000:F> tomorrow"
function findTimestamp(input: string, timezone: string, now: Date) {
	const timestamps = [...input.matchAll(TIMESTAMP_REGEX)].map(({ index, 0: text, 1: seconds }) => ({ index, text, date: readTimestamp(seconds) }));
	const intended = timestamps.find(({ index, date }) => date > now && !BEFORE_TEXT_REGEX.test(input.slice(0, index)));
	return intended ?? (timestamps.length > 0 && !findDate(input, timezone, now) ? timestamps[0] : undefined);
}

export function parseDate(input: string, timezone: string, now = new Date()): Date | ParseError {
	const found = findTimestamp(input, timezone, now) ?? findDate(input, timezone, now, true);
	if (!found) return 'no-date';
	return found.date <= now ? 'past' : found.date;
}

export function parseReminder(text: string, timezone: string, now = new Date()): ParseResult {
	const input = text.replace(/ {2,}/g, ' ');
	if (findRecurrence(input) !== undefined) {
		const { rest, ending } = splitEnding(input, timezone, now);
		const phrase = findRecurrence(rest);
		if (typeof phrase === 'string' || !phrase) return { error: phrase ?? 'unclear-repeat' };
		return parseRecurringReminder(phrase, timezone, now, ending);
	}

	const timestamp = findTimestamp(input, timezone, now);
	if (timestamp) {
		if (timestamp.date <= now) return { error: 'past' };
		return { reminder: { reminderContent: getContent(input, [timestamp]), reminderDate: timestamp.date, timezone } };
	}

	// e.g. "tomorrow at 9am, she is free between 1pm and 3pm"
	const visible = hide(input, BETWEEN_TIMES_REGEX);
	const found = findDate(visible, timezone, now);
	const complete = found && findOtherHalf(visible, found, timezone, now);
	const { date, isFixed, hasTime, isDuration } = complete ?? found ?? {};
	if (visible !== input && !hasTime) return { error: 'unclear-time' };
	if (!found || !date) return { error: 'no-date' };
	const parts = complete ? [found, complete.part] : [found];
	const hasSeveralTimes = hasTime && !isDuration && parts.some(({ index, text: part }) => ANOTHER_TIME_REGEX.test(input.slice(index + part.length)));
	if (hasSeveralTimes) return { error: 'unclear-time' };
	if (date <= now) return { error: 'past' };
	return { reminder: { reminderContent: getContent(input, parts), reminderDate: date, ...(!isFixed && { timezone }) } };
}

// e.g. "friday at 9am", not "friday"
export const includesTime = (input: string, timezone: string, now = new Date()) => Boolean(findTimestamp(input, timezone, now) ?? findDate(input, timezone, now, true)?.hasTime);

export function parseRepeat(input: string, timezone: string, startDate: Date, now = new Date()): { reminderDate: Date, recurrence: Recurrence } | ParseError {
	const { rest, ending } = splitEnding(input, timezone, now);
	const phrase = findRecurrence(rest);
	if (typeof phrase === 'string') return phrase;
	if (!phrase) return 'unclear-repeat';

	if (!phrase.rest.trim() && !phrase.defaultTime && phrase.dayOfMonth === undefined && !phrase.rule.nth && !ending?.time) {
		const recurrence = addEnding({ ...phrase.rule, anchor: startDate, timezone }, ending);
		return typeof recurrence === 'string' ? recurrence : { reminderDate: startDate, recurrence };
	}

	const wall = toWallTime(startDate, timezone);
	const startOfDay = fromWallTime({ ...wall, hour: 0, minute: 0 }, timezone);
	const after = new Date(Math.max(now.getTime(), startOfDay.getTime() - 1));
	const defaultTime = phrase.defaultTime ?? { hour: wall.hour, minute: wall.minute };
	const { reminder, error } = parseRecurringReminder({ ...phrase, defaultTime }, timezone, after, ending);
	if (error !== undefined) return error;
	if (!reminder.recurrence || reminder.reminderContent !== DEFAULT_REMINDER_CONTENT) return 'unclear-repeat';
	return { reminderDate: reminder.reminderDate, recurrence: reminder.recurrence };
}

type Ending = {
	until?: Date,
	// e.g. "for 2 weeks"
	length?: { amount: number, unit: RecurrenceUnit },
	time?: { hour: number, minute: number },
	// timestamp of discord
	exact?: Date,
	// e.g. "until 5pm"
	isTimeOnly?: boolean,
};

const LAST_MOMENT = 59_999;
const endOfDay = (wall: WallTime, timezone: string) => new Date(fromWallTime({ ...wall, hour: 23, minute: 59 }, timezone).getTime() + LAST_MOMENT);

// "until june" excludes june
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
		const timestamp = STARTS_WITH_TIMESTAMP_REGEX.exec(text);
		if (timestamp) {
			const exact = readTimestamp(timestamp[1]);
			return { rest: remove(match.index, match[0].length + timestamp[0].length), ending: { until: endOfDay(toWallTime(exact, timezone), timezone), exact } };
		}
		const found = findEndDate(text, Boolean(match[1]), timezone, now);
		if (found) return { rest: remove(match.index, match[0].length + found.length), ending: found.ending };
	}
	return { rest: input };
}

function findEndDate(text: string, isEndOf: boolean, timezone: string, now: Date): { length: number, ending: Ending } | undefined {
	const today = toWallTime(now, timezone);
	const unit = isEndOf && END_OF_UNIT_REGEX.exec(text);
	if (unit) {
		const offset = unit[1] ? 1 : 0;
		const weekday = new Date(Date.UTC(today.year, today.month, today.day)).getUTCDay();
		const last = {
			day: { ...today, day: today.day + offset },
			// weeks end on sunday
			week: { ...today, day: today.day + (7 - weekday) % 7 + offset * 7 },
			month: { ...today, month: today.month + 1 + offset, day: 0 },
			year: { ...today, year: today.year + 1 + offset, month: 0, day: 0 },
		}[unit[2].toLowerCase() as 'day' | 'week' | 'month' | 'year'];
		return { length: unit[0].length, ending: { until: endOfDay(last, timezone) } };
	}

	const year = /^20\d\d\b/.exec(text);
	if (year) return { length: 4, ending: { until: endOfDay({ ...today, year: Number(year[0]) + (isEndOf ? 1 : 0), month: 0, day: 0 }, timezone) } };

	const found = findDate(text, timezone, now, true);
	if (found?.index !== 0) return undefined;
	const { wall, hasDay, hasWeekday, hasDate, hasTime } = found;
	const { length } = found.text;
	if (!hasDate) return { length, ending: { until: found.date, isTimeOnly: true } };

	const last = { ...wall };
	if (!hasDay && !hasWeekday) {
		if (isEndOf) last.month++;
		last.day = 0;
	} else if (!hasDay && wall.year === today.year && wall.month === today.month && wall.day === today.day) {
		// next week if today is friday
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

	let until = isWithinDay && ending.exact ? ending.exact : ending.until;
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
		// first day included
		until = isWithinDay ? new Date(fromWallTime(end, timezone).getTime() - 1) : endOfDay({ ...end, day: end.day - 1 }, timezone);
	}

	const result = { ...recurrence, until };
	return getNextOccurrence(result, anchor) ? result : 'ends-early';
}

// hidden parts are ignored
function splitTimes(input: string, visible: string, found?: FoundDate): { rest: string, times?: TimeOfDay[] } | ParseError {
	const match = TIMES_REGEX.exec(visible);
	if (!match) return { rest: input };
	// e.g. "at 8am discuss 9:30 and 10:30 slots"
	const isPartOfText = found?.hasTime && (match.index >= found.index + found.text.length || match.index + match[0].length <= found.index);
	if (isPartOfText) return { rest: input };
	const [list, prefix = '', first, others] = match;
	const texts = `${ first }${ others }`.match(new RegExp(TIME_PATTERN, 'gi'))!;
	const after = input.slice(match.index + list.length);
	if (texts.some(text => BARE_HOUR_REGEX.test(text))) {
		if (!prefix || !AFTER_BARE_HOUR_REGEX.test(after)) return { rest: input };
		// e.g. "at 9 and 10pm"
		if (texts.some(text => /m$/i.test(text))) return 'unclear-repeat';
	}

	const minutes = texts.map(text => {
		const time = parseTimeOfDay(text);
		return time ? time.hour * 60 + time.minute : NaN;
	});
	const sorted = [...new Set(minutes)].sort((a, b) => a - b);
	if (sorted.includes(NaN) || sorted.length > MAX_TIMES) return 'unclear-repeat';
	const isTooOften = sorted.length > 1 && sorted.some((minute, i) => (sorted[i + 1] ?? sorted[0] + 24 * 60) - minute < MIN_REPEAT_MINUTES);
	if (isTooOften) return 'too-often';
	return {
		rest: `${ input.slice(0, match.index) }${ prefix }${ first }${ after }`,
		...(sorted.length > 1 && { times: sorted.map(minute => ({ hour: Math.floor(minute / 60), minute: minute % 60 })) }),
	};
}

function parseRecurringReminder(phrase: RecurrencePhrase, timezone: string, now: Date, ending?: Ending): ParseResult {
	const isWithinDay = phrase.rule.unit === 'minute' || phrase.rule.unit === 'hour';
	const input = findDate(phrase.rest, timezone, now)
		? phrase.rest
		: phrase.rest.replace(TIMESTAMP_REGEX, (_, seconds: string) => formatInTimezone(readTimestamp(seconds), timezone));
	const hideText = (text: string) => hide(hide(text, DURATION_REGEX), BETWEEN_TIMES_REGEX);
	const original = findDate(hideText(input), timezone, now);
	if (!original?.hasTime && input.search(BETWEEN_TIMES_REGEX) >= 0) return { error: 'unclear-time' };
	const split = isWithinDay ? { rest: input } : splitTimes(input, hideText(input), original);
	if (typeof split === 'string') return { error: split };
	const { rest, times } = split;
	const found = times ? findDate(hideText(rest), timezone, now) : original;
	const writtenTimezone = found?.timezone ?? timezone;
	if (ending?.time && !found?.hasTime) phrase = { ...phrase, defaultTime: ending.time };
	if ((times && !found?.hasTime) || ((times || phrase.rule.nth) && writtenTimezone !== timezone)) return { error: 'unclear-repeat' };

	const dates = times && found
		? times.map(time => getFirstOccurrence(phrase, { ...found, wall: { ...found.wall, ...time } }, timezone, now))
		: [getFirstOccurrence(phrase, found, writtenTimezone, now)];
	const [reminderDate] = dates.filter(date => date > now).sort((a, b) => a.getTime() - b.getTime());
	if (!reminderDate) return { error: 'past' };
	const recurrence: Recurrence = { ...convertDays(phrase.rule, writtenTimezone, timezone, reminderDate), anchor: reminderDate, timezone, ...(times && { times }), ...(found?.hasTime && found.isFixed && { isFixed: true }) };

	// intended time if skipped by dst
	if (writtenTimezone === timezone && !isWithinDay && !times) {
		const time = getRecurrenceTime(phrase, found);
		const first = toWallTime(reminderDate, timezone);
		if (first.hour !== time.hour || first.minute !== time.minute) recurrence.time = time;
	}
	const limited = addEnding(recurrence, ending);
	if (typeof limited === 'string') return { error: limited };
	return { reminder: { reminderContent: getContent(rest, found && [found]), reminderDate, recurrence: limited } };
}

function getContent(input: string, dates: { index: number, text: string }[] = []) {
	const parts = [input];
	for (const date of dates.toReversed()) {
		// keeps "turn the light on tomorrow"
		const preposition = /^(\d|<t:|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(date.text)
			? /(^|\s)(on|at|by|from|until|starting|beginning|@)\s*$/i
			: DAY_TIME_REGEX.test(date.text) ? /(^|\s)(at|by|(in|during)\s+the)\s*$/i : /(^|\s)(at|by|from|until|starting|beginning)\s*$/i;
		const [text] = parts;
		parts.splice(0, 1, text.slice(0, date.index).replace(preposition, ''), text.slice(date.index + date.text.length));
	}
	const content = parts
		.map(part => part.trim())
		.reduce((text, part, i) => {
			if (!text) return i > 0 ? part.replace(LEADING_PUNCTUATION_REGEX, '') : part;
			// date was in brackets
			if (text.endsWith('(') && part.startsWith(')')) return `${ text.slice(0, -1) }${ part.slice(1) }`.trim();
			return /^[,.;!?)]/.test(part) ? text + part : `${ text } ${ part }`.trim();
		}, '')
		.replace(/ {2,}/g, ' ')
		.replace(/^remind me\b\s*/i, '')
		.replace(/^(to|that|about)\s+/i, '')
		.trim();
	return truncate(content, MAX_REMINDER_LENGTH) || DEFAULT_REMINDER_CONTENT;
}

const getClockOptions = (is12Hour: boolean) => ({ hour: is12Hour ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: is12Hour ? 'h12' : 'h23' }) as const;

export const is12HourByDefault = (timezone: string) => MONTH_FIRST_TIMEZONES.test(timezone);

export function formatInTimezone(date: Date, timezone: string, is12Hour = false) {
	return getFormatter('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric', ...getClockOptions(is12Hour) }).format(date);
}

export function formatTimeUntil(date: Date, now = new Date()) {
	const seconds = Math.max(0, Math.round((date.getTime() - now.getTime()) / 1000));
	const minutes = Math.round(seconds / 60);
	const parts: [number, string][] = seconds < 60
		? [[seconds, 'second']]
		: [[Math.floor(minutes / 1440), 'day'], [Math.floor(minutes / 60) % 24, 'hour'], [minutes % 60, 'minute']];
	const text = parts.filter(([amount]) => amount > 0).map(([amount, unit]) => `${ amount } ${ unit }${ amount === 1 ? '' : 's' }`).join(' ');
	return text ? `in ${ text }` : 'now';
}

export function formatDay(date: Date, timezone: string) {
	return getFormatter('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatClock(date: Date, timezone: string, is12Hour = false) {
	return getFormatter('en-GB', { timeZone: timezone, ...getClockOptions(is12Hour) }).format(date);
}

export function parseTimeOfDay(input: string) {
	const text = input.trim();
	// chrono ignores plain numbers
	const found = findDate(/^\d{1,2}$/.test(text) ? `at ${ text }:00` : text, 'UTC', new Date());
	return found?.hasTime && !found.hasDate ? { hour: found.wall.hour, minute: found.wall.minute } : undefined;
}
