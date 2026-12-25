import { Client } from 'discord.js';
import { config } from '../config';
import { findDueSummaries, rescheduleSummary, resetCanReceiveDMs } from '../utils/databaseAcces';
import { UserSettings } from '../utils/DBTypes';
import { hoursToMs, minutesToMs, stringify } from '../utils/functions';
import { logError, logWarn } from '../utils/logHelpers';
import { isPermanentError } from '../utils/reminders';
import { getNextSummaryDate, renderSummary } from '../utils/summary';

const RETRY_DELAY = minutesToMs(5);
// A morning summary isn't useful in the evening
const SKIP_AFTER = hoursToMs(3);

/**
 * Sends the daily summary to everyone who enabled it
 */
export async function sendSummaries(client: Client) {
	try {
		await Promise.all((await findDueSummaries()).map(settings => sendSummary(client, settings)));
	} catch (err) {
		logError(`state="sendSummaries" error="${ stringify(err) }"`);
	}
}

async function sendSummary(client: Client, { _id: userId, timezone, summary }: UserSettings) {
	if (!summary) return;
	try {
		const next = getNextSummaryDate(summary.hour, summary.minute, timezone ?? config.defaultTimezone);
		// Reschedule first, so the summary never gets sent twice
		if (!await rescheduleSummary(userId, summary.nextAt, next)) return;

		// The date moves if sending has to be retried, compare with the time it was meant for
		const intended = next.getTime() - hoursToMs(24);
		if (Date.now() - intended > SKIP_AFTER) return;

		const { isEmpty, message } = await renderSummary(userId, true);
		if (isEmpty) return;
		try {
			await client.users.send(userId, message);
		} catch (err) {
			logWarn(`msg="couldn't send summary" error="${ stringify(err) }"`);
			if (isPermanentError(err)) {
				await resetCanReceiveDMs(userId);
			} else {
				await rescheduleSummary(userId, next, new Date(Date.now() + RETRY_DELAY));
			}
		}
	} catch (err) {
		logError(`state="sendSummary" error="${ stringify(err) }"`);
	}
}
