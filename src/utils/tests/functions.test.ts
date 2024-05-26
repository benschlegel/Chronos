import { describe, test, expect } from 'bun:test';
import { secondsToMs } from '../functions';

describe('time converstion', () => {
	describe('seconds to ms', () => {
		test('seconds(3.5) to be 3500', () => {
			expect((secondsToMs(3.5))).toBe(3500);
		});
	});
});
