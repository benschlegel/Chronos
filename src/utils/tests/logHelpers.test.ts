import { describe, test, expect, beforeAll } from 'bun:test';
import { logBanner, logDebug, logError, logInfo, logTrace, logWarn } from '../logHelpers';

describe('logging', () => {
	// disable console.log so things won't get printed during tests
	beforeAll(() => {
		console.log = function() {return;};
	});

	describe('info', () => {
		test('logInfo("msg="test"") to contain level="info"', () => {
			expect((logInfo('msg="test"'))).toContain('level="info"');
		});

		test('logInfo("msg="test"") to be formatted correctly', () => {
			expect((logInfo('msg="test"'))).toBe('\u001B[42mlevel="info"\u001B[49m msg="\u001B[32mtest\u001B[39m"');
		});

		test('logInfo with multiple keys to be formatted correctly', () => {
			expect((logInfo('msg="test" keyTwo="value"'))).toBe('\u001B[42mlevel="info"\u001B[49m msg="\u001B[32mtest\u001B[39m" keyTwo="\u001B[32mvalue\u001B[39m"');
		});

		test('empty logInfo() to contain level="info"', () => {
			expect((logInfo(''))).toContain('level="info"');
		});
	});

	describe('trace', () => {
		test('logTrace("msg="test"") to contain level="trace"', () => {
			expect((logTrace('msg="test"'))).toContain('level="trace"');
		});

		test('logTrace("msg="test"") to be formatted correctly', () => {
			expect((logTrace('msg="test"'))).toBe('\u001B[90mlevel="trace" msg="test"\u001B[39m');
		});

		test('empty logTrace() to contain level="trace"', () => {
			expect((logTrace(''))).toContain('level="trace"');
		});
	});

	describe('debug', () => {
		test('logDebug("msg="test"") to contain level="debug"', () => {
			expect((logDebug('msg="test"'))).toContain('level="debug"');
		});

		test('logDebug("msg="test"") to be formatted correctly', () => {
			expect((logDebug('msg="test"'))).toBe('\u001B[43mlevel="debug"\u001B[49m msg="\u001B[33mtest\u001B[39m"');
		});

		test('logDebug with multiple keys to be formatted correctly', () => {
			expect((logDebug('msg="test" keyTwo="value"'))).toBe('\u001B[43mlevel="debug"\u001B[49m msg="\u001B[33mtest\u001B[39m" keyTwo="\u001B[33mvalue\u001B[39m"');
		});

		test('empty logDebug() to contain level="debug"', () => {
			expect((logDebug(''))).toContain('level="debug"');
		});
	});

	describe('error', () => {
		test('logError("msg="test"") to contain level="error"', () => {
			expect((logError('msg="test"'))).toContain('level="error"');
		});

		test('logError("msg="test"") to be formatted correctly', () => {
			expect((logError('msg="test"'))).toContain('\u001B[41mlevel="error"\u001B[49m');
		});

		test('empty logError() to contain level="error"', () => {
			expect((logError(''))).toContain('level="error"');
		});
	});

	describe('warn', () => {
		test('logWarn("msg="test"") to contain level="warn"', () => {
			expect((logWarn('msg="test"'))).toContain('level="warn"');
		});

		test('empty logWarn() to contain level="warn"', () => {
			expect((logWarn(''))).toContain('level="warn"');
		});
	});

	describe('banner', () => {
		test('logBanner("chronos") to be formatted correctly', () => {
			expect((logBanner('chronos'))).toBe('\u001B[33mchronos\u001B[39m');
		});
	});
});
