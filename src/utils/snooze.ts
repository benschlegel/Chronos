import { getUserSettings } from './databaseAcces';
import { minutesToMs, stringify } from './functions';
import { logWarn } from './logHelpers';
import { parseDate, ParseError } from './time';

/** The value is either an amount of minutes or a text like "tomorrow morning" */
export interface SnoozePreset { label: string, value: string }

// The buttons for a custom time and "Done" have to fit into the same row
export const MAX_SNOOZE_PRESETS = 3;
// Presets are part of the button id, which is limited to 100 characters
export const MAX_PRESET_LENGTH = 30;

export const DEFAULT_SNOOZE_PRESETS: SnoozePreset[] = [
	{ label: '10 min', value: '10' },
	{ label: '1 hour', value: '60' },
	{ label: '1 day', value: String(24 * 60) },
];

/**
 * Returns the presets for a message. If it's meant for several people, everyone gets the defaults.
 */
export async function getSnoozePresets(userIds: string[]): Promise<SnoozePreset[]> {
	if (userIds.length !== 1) return DEFAULT_SNOOZE_PRESETS;
	try {
		const presets = (await getUserSettings(userIds[0]))?.snoozePresets;
		return presets?.length ? presets.map(text => ({ label: text, value: text })) : DEFAULT_SNOOZE_PRESETS;
	} catch (err) {
		// Not important enough to delay a reminder
		logWarn(`msg="couldn't load snooze presets" error="${ stringify(err) }"`);
		return DEFAULT_SNOOZE_PRESETS;
	}
}

export function parsePreset(value: string, timezone: string): Date | ParseError {
	return /^\d+$/.test(value) ? new Date(Date.now() + minutesToMs(Number(value))) : parseDate(value, timezone);
}
