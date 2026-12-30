import { describe, expect, test } from 'vitest';
import { getReminderSuggestions } from '../../commands/remindme';
import { toWallTime } from '../recurrence';
import { formatInTimezone, formatTimeUntil, getTimezoneOffset, isValidTimezone, parseDate, parseReminder } from '../time';
import { findTimezone, searchTimezones } from '../timezones';

const VIENNA = 'Europe/Vienna';
// friday, 13:00 in Vienna
const NOW = new Date('2026-12-25T12:00:00Z');

const parse = (input: string, timezone = VIENNA, now = NOW) => {
	const { reminder } = parseReminder(input, timezone, now);
	return reminder && [reminder.reminderContent, reminder.reminderDate.toISOString()];
};

describe('parseReminder', () => {
	test.each([
		['call mom tomorrow at 9am', 'call mom', '2026-12-26T08:00:00.000Z'],
		['remind me to call mom tomorrow at 9am', 'call mom', '2026-12-26T08:00:00.000Z'],
		['in 2 hours take out the trash', 'take out the trash', '2026-12-25T14:00:00.000Z'],
		['stretch in 30 seconds', 'stretch', '2026-12-25T12:00:30.000Z'],
		['pay tomorrow at 9am the rent', 'pay the rent', '2026-12-26T08:00:00.000Z'],
		['meeting on 3/4 at 5pm', 'meeting', '2027-04-03T15:00:00.000Z'],
		['finish the report by tomorrow at 5pm', 'finish the report', '2026-12-26T16:00:00.000Z'],
		['turn the light on tomorrow at 5pm', 'turn the light on', '2026-12-26T16:00:00.000Z'],
		['in 5 minutes', 'Reminder', '2026-12-25T12:05:00.000Z'],
		['wake up at 8am', 'wake up', '2026-12-26T07:00:00.000Z'],
		['wake up tomorrow morning', 'wake up', '2026-12-26T07:00:00.000Z'],
	])('%s', (input, content, date) => {
		expect(parse(input)).toEqual([content, date]);
	});

	test.each([
		['stretch in 2h45', 'stretch', '2026-12-25T14:45:00.000Z'],
		['2h45 stretch', 'stretch', '2026-12-25T14:45:00.000Z'],
		['in 2H05 check the oven', 'check the oven', '2026-12-25T14:05:00.000Z'],
		['stretch in 2h45m', 'stretch', '2026-12-25T14:45:00.000Z'],
		['in 1h30 watch the 2h45 movie', 'watch the 2h45 movie', '2026-12-25T13:30:00.000Z'],
		['2h45 movie tomorrow at 9am', '2h45 movie', '2026-12-26T08:00:00.000Z'],
		['in 1h30 prepare for tomorrow', 'prepare for tomorrow', '2026-12-25T13:30:00.000Z'],
		['meditate for 1h30 every day at 9am', 'meditate for 1h30', '2026-12-26T08:00:00.000Z'],
	])('short duration: %s', (input, content, date) => {
		expect(parse(input)).toEqual([content, date]);
	});

	test.each([
		['game night saturday at 8pm', 'game night', '2026-12-26T19:00:00.000Z'],
		['movie night tomorrow at 8pm', 'movie night', '2026-12-26T19:00:00.000Z'],
		['game night on 24 march at 8pm', 'game night', '2027-03-24T19:00:00.000Z'],
		['game night at 8pm', 'game night', '2026-12-25T19:00:00.000Z'],
		['evening walk in 2 hours', 'evening walk', '2026-12-25T14:00:00.000Z'],
		['game night in 2h45', 'game night', '2026-12-25T14:45:00.000Z'],
		['night watch evening shift saturday at 10pm', 'night watch evening shift', '2026-12-26T21:00:00.000Z'],
		['poker saturday night', 'poker', '2026-12-26T19:00:00.000Z'],
		['poker tomorrow night at 9pm', 'poker', '2026-12-26T20:00:00.000Z'],
		['call mom this evening', 'call mom', '2026-12-25T19:00:00.000Z'],
		['call mom in the evening', 'call mom', '2026-12-25T19:00:00.000Z'],
		['remind me at night to lock the door', 'lock the door', '2026-12-25T19:00:00.000Z'],
		['evening', 'Reminder', '2026-12-25T19:00:00.000Z'],
	])('time of day as part of the text: %s', (input, content, date) => {
		expect(parse(input)).toEqual([content, date]);
	});

	test.each([
		['saturday game night at 8pm', 'game night', '2026-12-26T19:00:00.000Z'],
		['tomorrow call mom 9am', 'call mom', '2026-12-26T08:00:00.000Z'],
		['today call mom at 5pm', 'call mom', '2026-12-25T16:00:00.000Z'],
		['saturday: gym at 6 with bob', 'gym with bob', '2026-12-26T05:00:00.000Z'],
		['24 march dentist at 14:15', 'dentist', '2027-03-24T13:15:00.000Z'],
		['in 2 days call mom at 9am', 'call mom', '2026-12-27T08:00:00.000Z'],
		['tomorrow, call mom in the evening', 'call mom', '2026-12-26T19:00:00.000Z'],
		['tomorrow evening movie at 9', 'movie', '2026-12-26T20:00:00.000Z'],
		['tomorrow stretch for 10 min at 9am', 'stretch for 10 min', '2026-12-26T08:00:00.000Z'],
		['july 5 bbq at 3pm', 'bbq', '2027-07-05T13:00:00.000Z'],
		['at 8pm game night on saturday', 'game night', '2026-12-26T19:00:00.000Z'],
		['8pm movie tomorrow', 'movie', '2026-12-26T19:00:00.000Z'],
	])('date and time are separated by text: %s', (input, content, date) => {
		expect(parse(input)).toEqual([content, date]);
	});

	test.each([
		['saturday book a table for 8pm', 'book a table for 8pm', '2026-12-26T11:00:00.000Z'],
		['tomorrow prepare slides for 3pm meeting', 'prepare slides for 3pm meeting', '2026-12-26T12:00:00.000Z'],
		['tomorrow watch the 9pm news', 'watch the 9pm news', '2026-12-26T12:00:00.000Z'],
		['tomorrow buy milk at 3 shops', 'buy milk at 3 shops', '2026-12-26T12:00:00.000Z'],
		['saturday game night', 'game night', '2026-12-26T11:00:00.000Z'],
		['tomorrow at 9am call mom about 5pm', 'call mom about 5pm', '2026-12-26T08:00:00.000Z'],
		['in 2 hours prepare for 6pm', 'prepare for 6pm', '2026-12-25T14:00:00.000Z'],
		['at 5pm prepare slides for monday', 'prepare slides for monday', '2026-12-25T16:00:00.000Z'],
		['at 5pm finish the report by monday', 'finish the report by monday', '2026-12-25T16:00:00.000Z'],
		['at 5pm send notes from yesterday', 'send notes from yesterday', '2026-12-25T16:00:00.000Z'],
	])('other times and dates stay part of the text: %s', (input, content, date) => {
		expect(parse(input)).toEqual([content, date]);
	});

	test('punctuation around the date does not stay behind', () => {
		const contentOf = (input: string) => parse(input)?.[0];
		expect(contentOf('tomorrow, call mom')).toBe('call mom');
		expect(contentOf('call mom tomorrow, bring cake')).toBe('call mom, bring cake');
		expect(contentOf('call mom (tomorrow at 9am)')).toBe('call mom');
		expect(contentOf('call mom tomorrow :)')).toBe('call mom :)');
	});

	test('a time of day within the text is not enough', () => {
		expect(parseReminder('game night', VIENNA, NOW).error).toBe('no-date');
		expect(parseDate('evening', VIENNA, NOW)).toEqual(new Date('2026-12-25T19:00:00Z'));
	});

	test('remembers the timezone of clock times, but not of durations', () => {
		const timezoneOf = (input: string) => parseReminder(input, VIENNA, NOW).reminder?.timezone;
		for (const input of ['x tomorrow at 9am', 'x friday', 'x tonight']) expect(timezoneOf(input)).toBe(VIENNA);
		for (const input of ['x in 2 hours', 'x in 3 days', 'x tomorrow', 'x tomorrow at 9am EST']) expect(timezoneOf(input)).toBeUndefined();
	});

	test('short durations are not confused with times', () => {
		expect(parseReminder('x at 14h30', VIENNA, NOW).error).toBe('no-date');
		expect(parseReminder('x every 2h45', VIENNA, NOW).error).toBe('unclear-repeat');
	});

	test('uses the timezone of the user', () => {
		expect(parse('x tomorrow at 9am', 'Asia/Tokyo')?.[1]).toBe('2026-12-26T00:00:00.000Z');
		expect(parse('x tomorrow at 9am', 'America/New_York')?.[1]).toBe('2026-12-26T14:00:00.000Z');
		expect(parse('x tomorrow at 9am', 'Asia/Kolkata')?.[1]).toBe('2026-12-26T03:30:00.000Z');
	});

	test('the order of day and month depends on the timezone', () => {
		const dayOf = (date: string, timezone: string) => {
			const { reminderDate } = parseReminder(`x on ${ date } at noon`, timezone, NOW).reminder!;
			return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short' }).format(reminderDate);
		};
		for (const timezone of [VIENNA, 'Europe/London', 'Australia/Sydney', 'America/Sao_Paulo', 'America/Mexico_City', 'UTC']) {
			for (const date of ['3/4', '3/4/2027', '3-4-2027', '3.4.2027']) expect(dayOf(date, timezone)).toBe('3 Apr');
		}
		for (const timezone of ['America/New_York', 'America/Los_Angeles', 'America/Indianapolis', 'America/Indiana/Knox', 'Pacific/Honolulu', 'US/Eastern', 'EST', 'america/new_york', 'Asia/Manila']) {
			for (const date of ['3/4', '3/4/2027']) expect(dayOf(date, timezone)).toBe('4 Mar');
			expect(dayOf('3.4.2027', timezone)).toBe('3 Apr');
		}
		for (const timezone of [VIENNA, 'America/New_York']) {
			for (const date of ['14/3', '3/14', '14.3.2027', '2027-03-14']) expect(dayOf(date, timezone)).toBe('14 Mar');
		}
		expect(parse('x every day at 9am until 3/4')).toEqual(parse('x every day at 9am until 3 april'));
	});

	test('dates with dots can have a short year', () => {
		for (const timezone of [VIENNA, 'America/New_York']) {
			for (const [date, month, day] of [['4.3.27', 2, 4], ['04.03.27', 2, 4], ['10.3.27', 2, 10], ['4.12.27', 11, 4], ['4.3.2027', 2, 4]] as const) {
				const { reminder } = parseReminder(`dentist ${ date } at 3pm`, timezone, NOW);
				expect(reminder?.reminderContent, date).toBe('dentist');
				expect(toWallTime(reminder!.reminderDate, timezone), date).toEqual({ year: 2027, month, day, hour: 15, minute: 0 });
			}
		}
		const { reminder } = parseReminder('standup every day at 9am until 4.3.27', VIENNA, NOW);
		expect(reminder?.recurrence?.until).toEqual(new Date('2027-03-04T22:59:59.999Z'));
	});

	test('understands timestamps of discord', () => {
		expect(parse('raid at <t:1798800000:F>')).toEqual(['raid', '2027-01-01T10:40:00.000Z']);
		expect(parse('<t:1798800000> raid', 'America/New_York')).toEqual(['raid', '2027-01-01T10:40:00.000Z']);
		expect(parse('prepare for <t:1798800000:F> tomorrow at 9am')).toEqual(['prepare for <t:1798800000:F>', '2026-12-26T08:00:00.000Z']);
		expect(parse('friday party <t:1798800000:F>')).toEqual(['friday party', '2027-01-01T10:40:00.000Z']);
		expect(parse('raid on <t:1798800000:F>')).toEqual(['raid', '2027-01-01T10:40:00.000Z']);
		expect(parse('tomorrow at 9am discuss <t:1700000000:F>')).toEqual(['discuss <t:1700000000:F>', '2026-12-26T08:00:00.000Z']);
		expect(parseReminder('raid <t:1700000000:F>', VIENNA, NOW).error).toBe('past');
		expect(parseDate('<t:1798800000:R>', VIENNA, NOW)).toEqual(new Date('2027-01-01T10:40:00Z'));
	});

	test('versions and addresses are not dates', () => {
		for (const text of ['release 1.2.10 notes', 'release v4.3.27 notes', 'restart 192.168.1.27 again', 'release 4.3.27.1 notes']) {
			expect(parse(`${ text } tomorrow at 9am`), text).toEqual([text, '2026-12-26T08:00:00.000Z']);
		}
	});

	test('the day can follow the month in every timezone', () => {
		const now = new Date('2027-01-06T12:00:00Z');
		for (const timezone of ['Europe/London', 'America/New_York']) {
			for (const [text, month, day] of [['march 24', 2, 24], ['mar 31', 2, 31], ['june 5', 5, 5], ['24 march', 2, 24], ['june 30 2028', 5, 30]] as const) {
				const date = parseReminder(`dentist ${ text } at 3pm`, timezone, now).reminder?.reminderDate;
				expect(date && toWallTime(date, timezone), text).toEqual({ year: text.includes('2028') ? 2028 : 2027, month, day, hour: 15, minute: 0 });
			}
		}
		const { reminder } = parseReminder('standup every day at 9am until june 30', 'Europe/Vienna', now);
		expect(reminder?.recurrence?.until).toEqual(new Date('2027-06-30T21:59:59.999Z'));
	});

	test('handles clock changes between now and the reminder', () => {
		// CEST in summer, CET now
		expect(parse('x july 5 at 3pm')?.[1]).toBe('2027-07-05T13:00:00.000Z');
		const beforeChange = new Date('2027-03-27T22:30:00Z');
		expect(parse('x tomorrow at 9am', VIENNA, beforeChange)?.[1]).toBe('2027-03-28T07:00:00.000Z');
		expect(parse('x in 48 hours', VIENNA, beforeChange)?.[1]).toBe('2027-03-29T22:30:00.000Z');
	});

	test('reports missing and past dates', () => {
		expect(parseReminder('buy eggs', VIENNA, NOW).error).toBe('no-date');
		expect(parseReminder('buy eggs yesterday', VIENNA, NOW).error).toBe('past');
		expect(parseDate('nonsense', VIENNA, NOW)).toBe('no-date');
	});

	test('limits the length', () => {
		expect(parse(`${ 'a'.repeat(3000) } in 1 hour`)?.[0]).toHaveLength(1000);
	});
});

describe('timezones', () => {
	test('offsets', () => {
		expect(getTimezoneOffset('UTC', NOW)).toBe(0);
		expect(getTimezoneOffset('America/New_York', NOW)).toBe(-300);
		expect(getTimezoneOffset('Asia/Kolkata', NOW)).toBe(330);
	});

	test('search', () => {
		expect(searchTimezones('new york')).toContain('America/New_York');
		expect(searchTimezones('').length).toBeGreaterThan(5);
		expect(searchTimezones('a').length).toBe(25);
		expect(searchTimezones('austin')[0]).toBe('America/Chicago');
		expect(searchTimezones('San Francisco')[0]).toBe('America/Los_Angeles');
		expect(searchTimezones('münchen')[0]).toBe('Europe/Berlin');
		expect(searchTimezones('germany')[0]).toBe('Europe/Berlin');
		expect(searchTimezones('usa').length).toBeGreaterThan(3);
		expect(isValidTimezone('Europe/Vienna')).toBe(true);
		expect(isValidTimezone('Middle/Earth')).toBe(false);
	});

	test.each([
		['EST', 'America/New_York'], ['tokyo', 'Asia/Tokyo'], ['Europe/Vienna', 'Europe/Vienna'], ['india', 'Asia/Kolkata'], ['uk', 'Europe/London'], ['utc', 'UTC'],
		['usa', undefined], ['CST', undefined], ['middle earth', undefined], ['', undefined],
	])('%s is %s', (query, timezone) => {
		expect(findTimezone(query)).toBe(timezone);
	});

	test('renamed timezones are only listed once', () => {
		for (const name of ['America/Halifax', 'Asia/Ho_Chi_Minh', 'Asia/Kolkata', 'Asia/Karachi']) expect(searchTimezones(name)).toEqual([name]);
	});

	test.each([VIENNA, 'America/New_York', 'Asia/Kolkata', 'Australia/Sydney', 'UTC'])('formatted dates can be parsed again (%s)', timezone => {
		for (let day = 1; day < 400; day += 9) {
			const date = new Date(NOW.getTime() + day * 86_400_000 + day * 660_000);
			expect(parseDate(formatInTimezone(date, timezone), timezone, NOW)).toEqual(date);
			expect(parseDate(formatInTimezone(date, timezone, true), timezone, NOW)).toEqual(date);
		}
	});
});

describe('remaining time', () => {
	test.each([
		[20, 'in 20 seconds'],
		[59.8, 'in 1 minute'],
		[45 * 60 - 0.4, 'in 45 minutes'],
		[60 * 60, 'in 1 hour'],
		[2.75 * 3600, 'in 2 hours 45 minutes'],
		[86400 + 3600, 'in 1 day 1 hour'],
		[84 * 86400 + 90 * 60, 'in 84 days 1 hour 30 minutes'],
		[-5, 'now'],
	])('%s seconds: %s', (seconds, text) => {
		expect(formatTimeUntil(new Date(NOW.getTime() + seconds * 1000), NOW)).toBe(text);
	});
});

describe('suggestions while typing', () => {
	test('previews the date', () => {
		expect(getReminderSuggestions('call mom tomorrow at 9am', VIENNA, NOW)).toEqual([
			{ name: '26 Dec 2026, 09:00 → call mom', value: 'call mom tomorrow at 9am' },
		]);
	});

	test('suggests times if there is none', () => {
		const suggestions = getReminderSuggestions('call mom', VIENNA, NOW);
		expect(suggestions).toHaveLength(5);
		expect(suggestions[0]).toEqual({ name: '25 Dec 2026, 13:30 → call mom', value: 'call mom in 30 minutes' });
		expect(getReminderSuggestions('', VIENNA, NOW)).toHaveLength(5);
	});

	test('can use a 12-hour clock', () => {
		expect(getReminderSuggestions('call mom tomorrow at 6pm', VIENNA, NOW, true)[0].name).toBe('26 Dec 2026, 6:00 pm → call mom');
	});

	test('stays within the limits of discord', () => {
		for (const { name, value } of getReminderSuggestions('a'.repeat(200), VIENNA, NOW)) {
			expect(name.length).toBeLessThanOrEqual(100);
			expect(value).toContain('a'.repeat(200));
		}
	});
});
