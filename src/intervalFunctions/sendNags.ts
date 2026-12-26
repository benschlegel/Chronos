import { Client, Routes } from 'discord.js';
import { advanceNag, findDueNags, saveNagMessages } from '../utils/databaseAcces';
import { CreateReminder, SentMessage } from '../utils/DBTypes';
import { minutesToMs, stringify } from '../utils/functions';
import { logDebug, logError } from '../utils/logHelpers';
import { deliverReminder } from './sendReminders';

export const NAG_INTERVAL = minutesToMs(10);
// Two hours, afterwards it's unlikely that another message helps
export const MAX_NAGS = 12;

/**
 * Reminds everyone again who hasn't pressed "Done" yet
 */
export async function sendNags(client: Client) {
	try {
		await Promise.all((await findDueNags()).map(reminder => sendNag(client, reminder)));
	} catch (err) {
		logError(`state="sendNags" error="${ stringify(err) }"`);
	}
}

async function sendNag(client: Client, reminder: CreateReminder) {
	const { _id, nag } = reminder;
	if (!nag) return;
	try {
		const isLast = nag.count + 1 >= MAX_NAGS || nag.pending.length === 0;
		if (!await advanceNag(_id, nag, isLast ? undefined : new Date(Date.now() + NAG_INTERVAL)) || nag.pending.length === 0) return;

		const messages: Record<string, SentMessage> = {};
		// Only for those who are left. Others (e.g. a role) were mentioned the first time.
		await deliverReminder(client, { ...reminder, reminderDate: nag.dueAt, receiverIds: nag.pending, deliveredTo: undefined, mention: undefined }, { deliveredTo: new Set(), messages, isNag: true });
		if (!isLast) await saveNagMessages(_id, nag.dueAt, { ...nag.messages, ...messages });
		// Only keep the latest message
		await Promise.all(Object.keys(messages).map(key => deleteMessage(client, nag.messages[key])));
	} catch (err) {
		logError(`state="sendNag" id="${ _id }" error="${ stringify(err) }"`);
	}
}

async function deleteMessage(client: Client, message?: SentMessage) {
	if (!message) return;
	try {
		await client.rest.delete(Routes.channelMessage(message.channelId, message.messageId));
	} catch (err) {
		// The user might have deleted it
		logDebug(`msg="couldn't delete previous message" error="${ stringify(err) }"`);
	}
}
