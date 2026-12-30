import { describe, expect, test } from 'vitest';
import { Recurrence } from '../DBTypes';
import { findRecurrence, formatRecurrence, getNextOccurrence } from '../recurrence';
import { parseReminder, parseRepeat, parseTimeOfDay } from '../time';

const VIENNA = 'Europe/Vienna';
// friday, 13:00 in Vienna
const NOW = new Date('2026-12-25T12:00:00Z');

function parse(input: string, now = NOW) {
	const { reminder } = parseReminder(input, VIENNA, now);
	return reminder && [reminder.reminderContent, reminder.recurrence && formatRecurrence(reminder.recurrence), reminder.reminderDate.toISOString().slice(0, 16)];
}

function occurrences(rule: Partial<Recurrence>, anchor: string, amount: number, timezone = VIENNA) {
	const recurrence = { interval: 1, anchor: new Date(anchor), timezone, ...rule } as Recurrence;
	const dates = [recurrence.anchor];
	while (dates.length < amount) dates.push(getNextOccurrence(recurrence, dates.at(-1)!)!);
	return dates.map(date => date.toISOString().slice(0, 16));
}

describe('parsing recurring reminders', () => {
	test.each([
		['standup every monday at 9', 'standup', 'every Monday', '2026-12-28T08:00'],
		['every monday at 9 standup', 'standup', 'every Monday', '2026-12-28T08:00'],
		['standup every weekday at 9:30', 'standup', 'every weekday', '2026-12-28T08:30'],
		['gym every mon, wed and fri at 6pm', 'gym', 'every Monday, Wednesday and Friday', '2026-12-25T17:00'],
		['sleep in every weekend', 'sleep in', 'every weekend', '2026-12-26T08:00'],
		['every day at 8am take vitamins', 'take vitamins', 'every day', '2026-12-26T07:00'],
		['take vitamins every day at 3pm', 'take vitamins', 'every day', '2026-12-25T14:00'],
		['remind me to stretch every morning', 'stretch', 'every day', '2026-12-26T07:00'],
		['drink water every 2 hours', 'drink water', 'every 2 hours', '2026-12-25T14:00'],
		['drink water every 30 minutes', 'drink water', 'every 30 minutes', '2026-12-25T12:30'],
		['pay rent on the 1st of every month at 9am', 'pay rent', 'every month', '2027-01-01T08:00'],
		['pay rent every month on the 31st', 'pay rent', 'every month', '2026-12-31T08:00'],
		['every 2 weeks on friday at 5pm clean the kitchen', 'clean the kitchen', 'every 2 weeks', '2026-12-25T16:00'],
		['trash every other tuesday at 7pm', 'trash', 'every 2 Tuesday', '2026-12-29T18:00'],
		['birthday of anna every year on july 5 at 10am', 'birthday of anna', 'every year', '2027-07-05T08:00'],
		['report every month starting tomorrow at 10am', 'report', 'every month', '2026-12-26T09:00'],
		['call every friday afternoon', 'call', 'every Friday', '2026-12-25T14:00'],
		['call every monday morning', 'call', 'every Monday', '2026-12-28T07:00'],
		['every monday morning call', 'call', 'every Monday', '2026-12-28T07:00'],
		['game night every friday at 8pm', 'game night', 'every Friday', '2026-12-25T19:00'],
		['morning run every day at 7am', 'morning run', 'every day', '2026-12-26T06:00'],
		['water plants every 2nd day at 8pm', 'water plants', 'every 2 days', '2026-12-25T19:00'],
		['pay rent every 1st of the month', 'pay rent', 'every month', '2027-01-01T08:00'],
		['standup every week on monday and thursday at 9am', 'standup', 'every Monday and Thursday', '2026-12-28T08:00'],
		['gym every mon, wed, and fri at 6pm', 'gym', 'every Monday, Wednesday and Friday', '2026-12-25T17:00'],
		['gym every monday and every thursday at 6pm', 'gym', 'every Monday and Thursday', '2026-12-28T17:00'],
		['standup every monday to friday at 8am', 'standup', 'every weekday', '2026-12-28T07:00'],
		['drink water every 30 min', 'drink water', 'every 30 minutes', '2026-12-25T12:30'],
		['drink water every 2h', 'drink water', 'every 2 hours', '2026-12-25T14:00'],
		['drink water every 90min', 'drink water', 'every 90 minutes', '2026-12-25T13:30'],
		['drink water every 30m', 'drink water', 'every 30 minutes', '2026-12-25T12:30'],
		['water plants every 3d at 8pm', 'water plants', 'every 3 days', '2026-12-25T19:00'],
		['clean every 2w', 'clean', 'every 2 weeks', '2026-12-26T08:00'],
		['take vitamins daily at 9am', 'take vitamins', 'every day', '2026-12-26T08:00'],
		['daily at 9am take vitamins', 'take vitamins', 'every day', '2026-12-26T08:00'],
		['standup weekly on monday at 9am', 'standup', 'every week', '2026-12-28T08:00'],
		['pay rent monthly on the 1st', 'pay rent', 'every month', '2027-01-01T08:00'],
		['water plants weekly', 'water plants', 'every week', '2026-12-26T08:00'],
		['meditate every day for 10 minutes at 7am', 'meditate for 10 minutes', 'every day', '2026-12-26T06:00'],
		['work every day until done', 'work until done', 'every day', '2026-12-26T08:00'],
		['call every monday at 9am EST', 'call', 'every Monday', '2026-12-28T14:00'],
		// next day in Vienna
		['call every monday at 8pm EST', 'call', 'every Tuesday', '2026-12-29T01:00'],
	])('%s', (input, content, recurrence, date) => {
		expect(parse(input)).toEqual([content, recurrence, date]);
	});

	test('does not affect other reminders', () => {
		expect(parse('call everyone tomorrow at 9am')).toEqual(['call everyone', undefined, '2026-12-26T08:00']);
		expect(parse('read every page tomorrow at 9am')).toEqual(['read every page', undefined, '2026-12-26T08:00']);
		expect(parse('thank every 3 members tomorrow at 9am')).toEqual(['thank every 3 members', undefined, '2026-12-26T08:00']);
		expect(parse('join the daily tomorrow at 9am')).toEqual(['join the daily', undefined, '2026-12-26T08:00']);
		expect(parse('join the daily at 3pm')).toEqual(['join the daily', undefined, '2026-12-25T14:00']);
		expect(parse('buy monthly pass tomorrow at 9am')).toEqual(['buy monthly pass', undefined, '2026-12-26T08:00']);
		expect(parse('weekly report tomorrow at 9am')).toEqual(['weekly report', undefined, '2026-12-26T08:00']);
	});

	test.each([
		['x every monday until june', 'every Monday until 31 May 2027', '2026-12-28T08:00'],
		['x every monday until the end of june', 'every Monday until 30 Jun 2027', '2026-12-28T08:00'],
		['x every day until friday', 'every day until 1 Jan 2027', '2026-12-26T08:00'],
		['x every day at 9am for 2 weeks', 'every day until 8 Jan 2027', '2026-12-26T08:00'],
		['x every day for the next three days', 'every day until 28 Dec 2026', '2026-12-26T08:00'],
		['x every day until june 5 at 7am', 'every day until 5 Jun 2027', '2026-12-26T06:00'],
		['x every day at 7am until june 5 at 9am', 'every day until 5 Jun 2027', '2026-12-26T06:00'],
		['x every weekday until the end of next month', 'every weekday until 31 Jan 2027', '2026-12-28T08:00'],
		['until march x every 3 days at 8pm', 'every 3 days until 28 Feb 2027', '2026-12-25T19:00'],
		['x every month until 2028', 'every month until 31 Dec 2027', '2026-12-26T08:00'],
		['x every month until the 15th of june', 'every month until 15 Jun 2027', '2026-12-26T08:00'],
	])('%s ends', (input, recurrence, date) => {
		expect(parse(input)).toEqual(['x', recurrence, date]);
		const again = parseRepeat(recurrence, VIENNA, new Date(`${ date }Z`), NOW);
		expect(typeof again === 'object' && formatRecurrence(again.recurrence)).toBe(recurrence);
	});

	test('hourly reminders can end at a time', () => {
		const { recurrence } = parseReminder('x every hour until 5pm', VIENNA, NOW).reminder!;
		expect(recurrence!.until?.toISOString()).toBe('2026-12-25T16:00:00.000Z');
		expect(getNextOccurrence(recurrence!, new Date('2026-12-25T15:30:00Z'))?.toISOString()).toBe('2026-12-25T16:00:00.000Z');
		expect(getNextOccurrence(recurrence!, new Date('2026-12-25T16:00:00Z'))).toBeUndefined();
	});

	test('"for 2 weeks" is exactly 14 days', () => {
		const { reminderDate, recurrence } = parseReminder('x every day at 9am for 2 weeks', VIENNA, NOW).reminder!;
		let amount = 0;
		for (let date: Date | undefined = reminderDate; date; date = getNextOccurrence(recurrence!, date)) amount++;
		expect(amount).toBe(14);
	});

	test('rejects ends that are unclear or too early', () => {
		expect(parseReminder('x every day until 5pm', VIENNA, NOW).error).toBe('unclear-end');
		expect(parseReminder('x every day until tomorrow', VIENNA, NOW).error).toBe('ends-early');
		expect(parseReminder('x every year for 2 weeks', VIENNA, NOW).error).toBe('ends-early');
	});

	test.each([
		'x every first monday of the month at 9am', 'x every second monday of the month', 'x on the last friday of every month', 'x on the 1st and 15th of every month',
		'x every 15th', 'x every few days', 'x every january', 'x every monday at 9 and every thursday at 10',
		'x every 1.5h', 'x every 1.5 hours', 'x every 1h30m', 'x every two and a half hours', 'x every hour and a half', 'x every 2 and a half hours',
		'x every monday or tuesday at 9', 'x every weekday or saturday', 'x every day except sunday at 9', 'x every day at 9 except on sundays', 'x every day but friday', 'x daily except weekends',
		'x twice daily', 'x bi-weekly on monday',
	])('%s is rejected', input => {
		expect(parseReminder(input, VIENNA, NOW).error).toBe('unclear-repeat');
	});

	test('rejects reminders that repeat too often', () => {
		expect(parseReminder('spam every minute', VIENNA, NOW).error).toBe('too-often');
		expect(parseReminder('spam every 5m', VIENNA, NOW).error).toBe('too-often');
		expect(parseReminder('spam every 0 days', VIENNA, NOW).error).toBe('too-often');
	});

	test.each(['every day', 'every 3 days', 'every weekday', 'every weekend', 'every Monday and Thursday', 'every 2 Tuesday', 'every 2 weeks', 'every month', 'every 45 minutes'])('%s can be parsed again', text => {
		const phrase = findRecurrence(text);
		expect(typeof phrase === 'object' && formatRecurrence(phrase.rule)).toBe(text);
	});
});

describe('next occurrence', () => {
	test('keeps the clock time if the clocks change', () => {
		expect(occurrences({ unit: 'day' }, '2027-03-27T08:00:00Z', 3)).toEqual(['2027-03-27T08:00', '2027-03-28T07:00', '2027-03-29T07:00']);
		expect(occurrences({ unit: 'day' }, '2027-10-30T07:00:00Z', 3)).toEqual(['2027-10-30T07:00', '2027-10-31T08:00', '2027-11-01T08:00']);
	});

	test.each([
		[VIENNA, '2027-03-27T12:00:00Z', ['2027-03-28T01:30', '2027-03-29T00:30', '2027-03-30T00:30']],
		['America/New_York', '2027-03-13T17:00:00Z', ['2027-03-14T07:30', '2027-03-15T06:30', '2027-03-16T06:30']],
	])('a time that is skipped on the first day only affects that day (%s)', (timezone, now, expected) => {
		const { reminder } = parseReminder('x every day at 2:30am', timezone, new Date(now));
		const { anchor, ...rule } = reminder!.recurrence!;
		expect(occurrences(rule, anchor.toISOString(), 3, timezone)).toEqual(expected);
		expect(parseReminder('x tomorrow at 2:30am', timezone, new Date(now)).reminder!.reminderDate).toEqual(anchor);
	});

	test('months keep the original day', () => {
		expect(occurrences({ unit: 'month' }, '2027-01-31T08:00:00Z', 5)).toEqual(['2027-01-31T08:00', '2027-02-28T08:00', '2027-03-31T07:00', '2027-04-30T07:00', '2027-05-31T07:00']);
		expect(occurrences({ unit: 'year' }, '2028-02-29T08:00:00Z', 3)).toEqual(['2028-02-29T08:00', '2029-02-28T08:00', '2030-02-28T08:00']);
	});

	test('days of the week', () => {
		expect(occurrences({ unit: 'week', days: [1, 4] }, '2026-12-28T08:00:00Z', 4)).toEqual(['2026-12-28T08:00', '2026-12-31T08:00', '2027-01-04T08:00', '2027-01-07T08:00']);
		expect(occurrences({ unit: 'week', days: [2], interval: 2 }, '2026-12-29T18:00:00Z', 3)).toEqual(['2026-12-29T18:00', '2027-01-12T18:00', '2027-01-26T18:00']);
	});

	test('skips everything that was missed', () => {
		const daily = { unit: 'day', interval: 1, anchor: new Date('2020-01-01T08:00:00Z'), timezone: VIENNA } as const;
		expect(getNextOccurrence(daily, NOW)?.toISOString()).toBe('2026-12-26T08:00:00.000Z');
		const hourly = { unit: 'hour', interval: 5, anchor: new Date('2020-01-01T08:00:00Z'), timezone: VIENNA } as const;
		const next = getNextOccurrence(hourly, NOW)!.getTime() - NOW.getTime();
		expect(next).toBeGreaterThan(0);
		expect(next).toBeLessThanOrEqual(5 * 3_600_000);
	});

	test('every occurrence is after the previous one and never skips too much', () => {
		for (const timezone of [VIENNA, 'America/New_York', 'Australia/Lord_Howe']) {
			for (const [unit, max] of [['day', 1.1], ['week', 7.1], ['month', 31.1], ['year', 366.1]] as const) {
				const dates = occurrences({ unit }, '2026-01-31T01:30:00Z', 60, timezone).map(date => new Date(`${ date }Z`).getTime());
				for (let i = 1; i < dates.length; i++) {
					const days = (dates[i] - dates[i - 1]) / 86_400_000;
					expect(days).toBeGreaterThan(max * 0.85);
					expect(days).toBeLessThan(max);
				}
			}
		}
	});
});

test.each([['8am', 8, 0], ['20:30', 20, 30], ['7', 7, 0], ['noon', 12, 0]])('parseTimeOfDay(%s)', (input, hour, minute) => {
	expect(parseTimeOfDay(input)).toEqual({ hour, minute });
});

test.each(['tomorrow', 'whenever', '99'])('parseTimeOfDay(%s) is invalid', input => {
	expect(parseTimeOfDay(input)).toBeUndefined();
});
