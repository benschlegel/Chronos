import { CreateReminder } from './DBTypes';
import { minutesToMs } from './functions';
import { getShortestGap } from './recurrence';

export const EARLY_OPTIONS = [
	{ name: '10 minutes before', value: 10 },
	{ name: '30 minutes before', value: 30 },
	{ name: '1 hour before', value: 60 },
	{ name: '1 day before', value: 24 * 60 },
	{ name: '1 week before', value: 7 * 24 * 60 },
];
export const MAX_EARLY_MINUTES = Math.max(...EARLY_OPTIONS.map(({ value }) => value));

// still sent if it's a bit late
export const EARLY_WINDOW_MS = minutesToMs(5);

export const tooSoonText = '❌ This reminder is due too soon for that, choose a shorter time.';
export const tooFrequentText = '❌ This reminder repeats too often for that, choose a shorter time.';

export const formatEarly = (minutes: number) => EARLY_OPTIONS.find(({ value }) => value === minutes)?.name ?? `${ minutes } minutes before`;

export type EarlyFields = Pick<CreateReminder, 'earlyMinutes' | 'earlySentFor'>;

// error message if it could never be sent
export function getEarlyFields({ reminderDate, recurrence }: Pick<CreateReminder, 'reminderDate' | 'recurrence'>, minutes: number, tolerance = 0): EarlyFields | string {
	if (!minutes) return {};
	if (recurrence && getShortestGap(recurrence) < minutesToMs(minutes)) return tooFrequentText;
	const isPast = reminderDate.getTime() - minutesToMs(minutes) <= Date.now() - tolerance;
	if (isPast && !recurrence) return tooSoonText;
	return { earlyMinutes: minutes, ...(isPast && { earlySentFor: reminderDate }) };
}
