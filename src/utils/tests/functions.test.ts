import { describe, test, expect } from 'vitest';
import { formatDate, hoursToMs, minutesToMs, msToMHDMY, secondsToMs } from '../functions';

vi.mock('bun', () => ({
	default: {
		serve: vi.fn(() => ({
			fetch: vi.fn(() => Promise.resolve()),
			error: vi.fn(),
		})),
	},
}));

vi.mock('MongoDb', () => ({
	default: vi.fn(),
	MongoClient: {
		db: vi.fn(),
	},
}));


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
			expect(formatDate(date)).toBe('12/17/95, 03:24 AM');
		});

		test('formatDate(NaN) to be Invalid Date', () => {
			const date = new Date(8.64e15 + 1);
			expect(formatDate(date)).toBe('Invalid Date');
		});
	});
});
