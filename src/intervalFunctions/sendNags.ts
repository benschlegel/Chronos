import { Client, Routes } from 'discord.js';
import { advanceNag, findDueNags, saveNagMessages } from '../utils/databaseAcces';
import { CreateReminder, SentMessage } from '../utils/DBTypes';
import { minutesToMs, stringify } from '../utils/functions';
import { logDebug, logError } from '../utils/logHelpers';
import { deliverReminder } from './sendReminders';

export const NAG_INTERVAL = minutesToMs(10);
export const MAX_NAGS = 12;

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
		await deliverReminder(client, { ...reminder, receiverIds: nag.pending, deliveredTo: undefined, mention: undefined }, { deliveredTo: new Set(), messages, isNag: true });
		if (!isLast) await saveNagMessages(_id, nag.dueAt, { ...nag.messages, ...messages });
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
		logDebug(`msg="couldn't delete previous message" error="${ stringify(err) }"`);
	}
}
