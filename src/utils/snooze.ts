import { getUserSettings } from './databaseAcces';
import { minutesToMs, stringify } from './functions';
import { logWarn } from './logHelpers';
import { parseDate, ParseError } from './time';

// minutes or text, e.g. "tomorrow morning"
export interface SnoozePreset { label: string, value: string }

export const MAX_SNOOZE_PRESETS = 3;
// custom ids are limited to 100 characters
export const MAX_PRESET_LENGTH = 30;

export const DEFAULT_SNOOZE_PRESETS: SnoozePreset[] = [
	{ label: '10 min', value: '10' },
	{ label: '1 hour', value: '60' },
	{ label: '1 day', value: String(24 * 60) },
];

export async function getSnoozePresets([userId]: string[]): Promise<SnoozePreset[]> {
	try {
		const presets = (await getUserSettings(userId))?.snoozePresets;
		return presets?.length ? presets.map(text => ({ label: text, value: text })) : DEFAULT_SNOOZE_PRESETS;
	} catch (err) {
		logWarn(`msg="couldn't load snooze presets" error="${ stringify(err) }"`);
		return DEFAULT_SNOOZE_PRESETS;
	}
}

export function parsePreset(value: string, timezone: string): Date | ParseError {
	return /^\d+$/.test(value) ? new Date(Date.now() + minutesToMs(Number(value))) : parseDate(value, timezone);
}
