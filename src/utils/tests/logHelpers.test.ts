import { describe, test, expect, beforeAll } from 'bun:test';
import { logInfo } from '../logHelpers';

describe('logging', () => {
	// disable console.log so things won't get printed during tests
	beforeAll(() => {
		console.log = function() {return;};
	});

	describe('logInfo', () => {
		test('logInfo("msg="test"") to contain level="info"', () => {
			expect((logInfo('msg="test"'))).toContain('level="info"');
		});

		test('logInfo("msg="test"") to be formatted correctly', () => {
			expect((logInfo('msg="test"'))).toBe('\u001B[42mlevel="info"\u001B[49m msg="\u001B[32mtest\u001B[39m"');
		});
	});
});
