import { describe, expect, test } from 'vitest';
import { getReminderSuggestions } from '../../commands/remindme';
import { formatInTimezone, getTimezoneOffset, isValidTimezone, parseDate, parseReminder, searchTimezones } from '../time';

const VIENNA = 'Europe/Vienna';
// Friday, 13:00 in Vienna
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
		['meeting on 3/4 at 5pm', 'meeting', '2027-03-04T16:00:00.000Z'],
		['finish the report by tomorrow at 5pm', 'finish the report', '2026-12-26T16:00:00.000Z'],
		['turn the light on tomorrow at 5pm', 'turn the light on', '2026-12-26T16:00:00.000Z'],
		// Without anything else, discord would reject an empty text
		['in 5 minutes', 'Reminder', '2026-12-25T12:05:00.000Z'],
		// Already over today
		['wake up at 8am', 'wake up', '2026-12-26T07:00:00.000Z'],
		// Same as "every morning"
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

	test('short durations are not confused with times', () => {
		expect(parseReminder('x at 14h30', VIENNA, NOW).error).toBe('no-date');
		expect(parseReminder('x every 2h45', VIENNA, NOW).error).toBe('unclear-repeat');
	});

	test('uses the timezone of the user', () => {
		expect(parse('x tomorrow at 9am', 'Asia/Tokyo')?.[1]).toBe('2026-12-26T00:00:00.000Z');
		expect(parse('x tomorrow at 9am', 'America/New_York')?.[1]).toBe('2026-12-26T14:00:00.000Z');
		expect(parse('x tomorrow at 9am', 'Asia/Kolkata')?.[1]).toBe('2026-12-26T03:30:00.000Z');
	});

	test('handles clock changes between now and the reminder', () => {
		// CEST (+2) in summer, CET (+1) now
		expect(parse('x july 5 at 3pm')?.[1]).toBe('2027-07-05T13:00:00.000Z');
		const beforeChange = new Date('2027-03-27T22:30:00Z');
		expect(parse('x tomorrow at 9am', VIENNA, beforeChange)?.[1]).toBe('2027-03-28T07:00:00.000Z');
		// Durations are not affected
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
		expect(isValidTimezone('Europe/Vienna')).toBe(true);
		expect(isValidTimezone('Middle/Earth')).toBe(false);
	});

	test.each([VIENNA, 'America/New_York', 'Asia/Kolkata', 'Australia/Sydney', 'UTC'])('formatted dates can be parsed again (%s)', timezone => {
		for (let day = 1; day < 400; day += 9) {
			const date = new Date(NOW.getTime() + day * 86_400_000 + day * 660_000);
			expect(parseDate(formatInTimezone(date, timezone), timezone, NOW)).toEqual(date);
		}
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

	test('stays within the limits of discord', () => {
		expect(getReminderSuggestions('a'.repeat(200), VIENNA, NOW)).toEqual([]);
		for (const { name, value } of getReminderSuggestions('a'.repeat(80), VIENNA, NOW)) {
			expect(name.length).toBeLessThanOrEqual(100);
			expect(value.length).toBeLessThanOrEqual(100);
		}
	});
});
