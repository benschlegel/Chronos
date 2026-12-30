import { describe, test, expect } from 'vitest';
import { formatDate, getEmojiFromIndex, hoursToMs, minutesToMs, msToMHDMY, secondsToMs, stringify, truncate } from '../functions';

// TODO: use test.each
describe('time converstion', () => {
	describe('seconds-hours to ms', () => {
		test('seconds(3.5) to be 3500', () => {
			expect((secondsToMs(3.5))).toBe(3500);
		});

		test('minutes(5.5) to be 330000', () => {
			expect((minutesToMs(5.5))).toBe(330000);
		});

		test('hours(2) to be 7200000', () => {
			expect((hoursToMs(2))).toBe(7200000);
		});
	});

	describe('ms to formatted string', () => {
		test('msToMHDMY(7100000) to be "1h58m"', () => {
			expect((msToMHDMY(7100000))).toBe('1h58m');
		});

		test('msToMHDMY(3599) to fail (less than a minute)', () => {
			expect((msToMHDMY(3599))).toBe('');
		});

		test('msToMHDMY(60000) to be "1m"', () => {
			expect((msToMHDMY(60000))).toBe('1m');
		});

		test('msToMHDMY(123456789) to be "1d10h17m"', () => {
			expect((msToMHDMY(123456789))).toBe('1d10h17m');
		});
	});

	describe('format dates as string', () => {
		test('formatDate(1995, 11, 17, 3, 24, 0) to be "12/17/95, 03:24 AM"', () => {
			const date = new Date(1995, 11, 17, 3, 24, 0);
			expect(formatDate(date, 'de-EN')).toBe('17.12.95, 03:24');
		});

		test('formatDate(NaN) to be Invalid Date', () => {
			const date = new Date(8.64e15 + 1);
			expect(formatDate(date)).toBe('Invalid Date');
		});
	});
});

describe('text helpers', () => {
	test.each([[0, '1️⃣'], [8, '9️⃣'], [9, '1️⃣0️⃣'], [10, '1️⃣1️⃣'], [19, '2️⃣0️⃣']])('getEmojiFromIndex(%i) to be %s', (index, emoji) => {
		expect(getEmojiFromIndex(index)).toBe(emoji);
	});

	test('stringify keeps error messages and handles undefined', () => {
		expect(stringify(new TypeError('some "error"'))).toContain('TypeError: some');
		expect(stringify(undefined)).toBe('undefined');
	});

	test('stringify leaves out ids', () => {
		expect(stringify(new Error('dup key: { _id: "200000000000000001" } after 1000ms'))).toBe('\'Error: dup key: { _id: \\\'<id>\\\' } after 1000ms\'');
	});

	test('truncate respects the limit and does not split emojis', () => {
		expect(truncate('short', 5)).toBe('short');
		expect(truncate('too long', 5)).toBe('too…');
		expect(truncate('abc😀def', 5)).toBe('abc…');
	});
});
