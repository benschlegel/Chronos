import { describe, test, expect, beforeAll } from 'bun:test';
import { logDebug, logInfo, logTrace } from '../logHelpers';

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

		test('empty logInfo() to contain level="info"', () => {
			expect((logInfo(''))).toContain('level="info"');
		});
	});

	describe('logDebug', () => {
		test('logDebug("msg="test"") to contain level="debug"', () => {
			expect((logDebug('msg="test"'))).toContain('level="debug"');
		});

		test('logDebug("msg="test"") to be formatted correctly', () => {
			expect((logDebug('msg="test"'))).toBe('\u001B[43mlevel="debug"\u001B[49m msg="\u001B[33mtest\u001B[39m"');
		});

		test('empty logDebug() to contain level="debug"', () => {
			expect((logDebug(''))).toContain('level="debug"');
		});
	});

	describe('logTrace', () => {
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
});
