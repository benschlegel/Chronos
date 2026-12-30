import { Client } from 'discord.js';
import { claimEarlyReminder, findDueEarlyReminders, releaseEarlyReminder } from '../utils/databaseAcces';
import { CreateReminder, SentMessage } from '../utils/DBTypes';
import { stringify } from '../utils/functions';
import { logError } from '../utils/logHelpers';
import { deliverReminder } from './sendReminders';

interface Progress {
	date: number;
	earlyMinutes?: number;
	deliveredTo: Set<string>;
	messages: Record<string, SentMessage>;
}

// only for those that need another attempt
const progress = new Map<string, Progress>();

export async function sendEarlyReminders(client: Client) {
	for (const [id, { date }] of progress) {
		if (date <= Date.now()) progress.delete(id);
	}
	try {
		await Promise.all((await findDueEarlyReminders()).map(reminder => sendEarly(client, reminder)));
	} catch (err) {
		logError(`state="sendEarlyReminders" error="${ stringify(err) }"`);
	}
}

async function sendEarly(client: Client, reminder: CreateReminder) {
	const { _id, earlyMinutes } = reminder;
	const date = reminder.reminderDate.getTime();
	try {
		// prevents sending twice
		if (!await claimEarlyReminder(reminder)) return;
		const previous = progress.get(_id);
		const current = previous?.date === date && previous.earlyMinutes === earlyMinutes ? previous : { date, earlyMinutes, deliveredTo: new Set<string>(), messages: {} };
		progress.set(_id, current);
		if (await tryDelivery(client, reminder, current)) {
			progress.delete(_id);
		} else {
			// next attempt in a minute
			await releaseEarlyReminder(reminder);
		}
	} catch (err) {
		logError(`state="sendEarly" id="${ _id }" error="${ stringify(err) }"`);
	}
}

async function tryDelivery(client: Client, reminder: CreateReminder, { deliveredTo, messages }: Progress) {
	try {
		return await deliverReminder(client, { ...reminder, deliveredTo: undefined }, { deliveredTo, messages, isEarly: true });
	} catch (err) {
		logError(`state="sendEarly" id="${ reminder._id }" error="${ stringify(err) }"`);
		return false;
	}
}
