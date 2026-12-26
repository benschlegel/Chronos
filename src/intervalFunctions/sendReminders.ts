import { Client, EmbedBuilder, Message, MessageCreateOptions, TimestampStyles, time } from 'discord.js';
import { deliveredReminderRows } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { reminderTimeGauge, sentReminderAmountGauge } from '../monitoring/prometheus';
import { addDeliveredReceivers, findDueReminders, rescheduleReminder, resetCanReceiveDMs, setReminderDone } from '../utils/databaseAcces';
import { CreateReminder, Nag, SentMessage } from '../utils/DBTypes';
import { hoursToMs, minutesToMs, stringify, truncate } from '../utils/functions';
import { logDebug, logError, logWarn } from '../utils/logHelpers';
import { formatRecurrence, getNextOccurrence } from '../utils/recurrence';
import { isPermanentError } from '../utils/reminders';
import { getSnoozePresets, SnoozePreset } from '../utils/snooze';
import { NAG_INTERVAL } from './sendNags';

const RETRY_DELAY = minutesToMs(1);
const GIVE_UP_AFTER = hoursToMs(24);
const LATE_AFTER = minutesToMs(5);

/**
 * What already happened to a reminder that isn't done yet. It's kept in memory in addition to the database,
 * so nothing is sent twice if the database can't be reached for a moment.
 */
interface Progress {
	// Progress is only valid for this date, reminders can be edited or repeat
	date: number;
	nextAttempt: number;
	// Not the date of the reminder, because it may be long overdue if the bot was offline
	firstFailedAt?: number;
	deliveredTo: Set<string>;
	// By user id, or 'channel'
	messages: Record<string, SentMessage>;
	isDelivered: boolean;
}

const progress = new Map<string, Progress>();
// Ids of reminders that are being sent right now
const inFlight = new Set<string>();
let isSearching = false;

function getProgress({ _id, reminderDate }: CreateReminder) {
	const date = reminderDate.getTime();
	let current = progress.get(_id);
	if (current?.date !== date) {
		current = { date, nextAttempt: 0, deliveredTo: new Set(), messages: {}, isDelivered: false };
		progress.set(_id, current);
	}
	return current;
}

/**
 * Searches for all due reminders of all users, then sends them.
 * Can be called again while reminders are still being sent, so slow requests don't delay other reminders.
 */
export async function sendReminders(client: Client) {
	const reminders = await claimDueReminders();
	if (reminders.length === 0) return;

	logDebug(`msg="sending ${ reminders.length } reminder(s) now."`);
	sentReminderAmountGauge.set(reminders.length);
	const endSend = reminderTimeGauge.startTimer({ send: 'send' });
	// A problem with one reminder must never affect the others
	await Promise.all(reminders.map(async reminder => {
		await processReminder(client, reminder);
		inFlight.delete(reminder._id);
	}));
	endSend();
}

/**
 * Finds due reminders that aren't being sent yet and marks them as in flight
 */
async function claimDueReminders(): Promise<CreateReminder[]> {
	// Results of overlapping searches could contain reminders that were sent in the meantime
	if (isSearching) return [];
	isSearching = true;
	try {
		// For the same reason, use what was in flight before searching
		const alreadyClaimed = new Set(inFlight);
		const endFind = reminderTimeGauge.startTimer({ find: 'find' });
		const dueReminders = await findDueReminders();
		endFind();

		// Forget reminders that were canceled or edited before they could be sent
		const dueIds = new Set(dueReminders.map(reminder => reminder._id));
		for (const id of progress.keys()) {
			if (!dueIds.has(id) && !inFlight.has(id)) progress.delete(id);
		}

		const claimed = dueReminders.filter(reminder => !alreadyClaimed.has(reminder._id) && getProgress(reminder).nextAttempt <= Date.now());
		for (const { _id } of claimed) inFlight.add(_id);
		return claimed;
	} catch (err) {
		logError(`state="sendReminders" error="${ stringify(err) }"`);
		return [];
	} finally {
		isSearching = false;
	}
}

async function processReminder(client: Client, reminder: CreateReminder) {
	const current = getProgress(reminder);
	try {
		// In case it couldn't be saved last time
		if (current.deliveredTo.size > 0) await saveDelivered(reminder, current.deliveredTo);
		// If only the database failed last time, there's nothing left to send
		current.isDelivered ||= await deliverReminder(client, reminder, { ...current, onDelivered: () => saveDelivered(reminder, current.deliveredTo) });
		if (!current.isDelivered) {
			current.firstFailedAt ??= Date.now();
			if (Date.now() - current.firstFailedAt <= GIVE_UP_AFTER) {
				current.nextAttempt = Date.now() + RETRY_DELAY;
				return;
			}
			logError(`msg="giving up on reminder" id="${ reminder._id }"`);
		}
		const nag: Nag | undefined = reminder.untilDone && current.isDelivered
			? { nextAt: new Date(Date.now() + NAG_INTERVAL), dueAt: reminder.reminderDate, count: 0, pending: reminder.receiverIds, messages: current.messages }
			: undefined;
		// Skips everything that was missed while the bot was offline
		const nextDate = reminder.recurrence && getNextOccurrence(reminder.recurrence, new Date());
		if (nextDate) {
			await rescheduleReminder(reminder, nextDate, nag);
		} else {
			await setReminderDone(reminder, nag);
		}
		progress.delete(reminder._id);
	} catch (err) {
		current.nextAttempt = Date.now() + RETRY_DELAY;
		logError(`state="sendReminder" id="${ reminder._id }" error="${ stringify(err) }"`);
	}
}

/**
 * Remembers who got the reminder, in case the bot is restarted before everyone else did.
 * Must not fail, otherwise a message that was already sent would count as an error.
 */
async function saveDelivered(reminder: CreateReminder, deliveredTo: Set<string>) {
	try {
		await addDeliveredReceivers(reminder, [...deliveredTo]);
	} catch (err) {
		logError(`msg="couldn't save receivers" id="${ reminder._id }" error="${ stringify(err) }"`);
	}
}

async function forgetDMs(userId: string) {
	try {
		await resetCanReceiveDMs(userId);
	} catch (err) {
		logError(`msg="couldn't update user" error="${ stringify(err) }"`);
	}
}

interface Delivery {
	// Receivers that were already reached, gets updated
	deliveredTo: Set<string>;
	// Gets updated with everything that was sent
	messages: Record<string, SentMessage>;
	onDelivered?: () => Promise<void>;
	// Whether the reminder was already sent before
	isNag?: boolean;
}

const toSentMessage = ({ channelId, id }: Message): SentMessage => ({ channelId, messageId: id });

/**
 * @returns false if (parts of) the reminder should be sent again later
 */
export async function deliverReminder(client: Client, reminder: CreateReminder, { deliveredTo, messages, onDelivered, isNag }: Delivery): Promise<boolean> {
	let note = '';
	if (reminder.sendInOriginalChannel) {
		try {
			messages.channel = toSentMessage(await sendInChannel(client, reminder, reminder.receiverIds, { isNag }));
			return true;
		} catch (err) {
			logWarn(`msg="couldn't send reminder in channel" id="${ reminder._id }" error="${ stringify(err) }"`);
			if (!isPermanentError(err)) return false;
			note = `-# I couldn't post this in <#${ reminder.channelId }>, so you're getting it here.`;
		}
	}

	const receivers = reminder.receiverIds.filter(id => !reminder.deliveredTo?.includes(id) && !deliveredTo.has(id));
	const unreachable: string[] = [];
	let isDone = true;

	await Promise.all(receivers.map(async receiverId => {
		try {
			const presets = await getSnoozePresets([receiverId]);
			messages[receiverId] = toSentMessage(await client.users.send(receiverId, createMessage(reminder, { note, presets, isNag, dueAt: reminder.reminderDate })));
		} catch (err) {
			logWarn(`msg="couldn't send reminder via DM" id="${ reminder._id }" error="${ stringify(err) }"`);
			if (isPermanentError(err)) {
				unreachable.push(receiverId);
				await forgetDMs(receiverId);
			} else {
				isDone = false;
			}
			return;
		}
		deliveredTo.add(receiverId);
		await onDelivered?.();
	}));

	// Users can disable DMs. Being pinged in the channel is better than missing the reminder.
	if (unreachable.length > 0 && !reminder.sendInOriginalChannel && reminder.guildId !== null) {
		try {
			const origin = { ...reminder, channelId: reminder.originChannelId ?? reminder.channelId };
			messages.channel = toSentMessage(await sendInChannel(client, origin, unreachable, { note: '-# I couldn\'t send you a DM, please check your privacy settings.', isNag }));
		} catch (err) {
			logError(`msg="couldn't reach receivers" id="${ reminder._id }" error="${ stringify(err) }"`);
			if (!isPermanentError(err)) return false;
		}
	}
	if (unreachable.length > 0) {
		for (const receiverId of unreachable) deliveredTo.add(receiverId);
		await onDelivered?.();
	}

	return isDone;
}

async function sendInChannel(client: Client, reminder: CreateReminder, receiverIds: string[], options: Pick<MessageOptions, 'note' | 'isNag'>) {
	const channel = await client.channels.fetch(reminder.channelId);
	if (!channel?.isSendable()) throw new Error('channel does not support messages');

	const tags = receiverIds.map(id => `<@${ id }>`);
	const allowedMentions: NonNullable<MessageCreateOptions['allowedMentions']> = { users: [...receiverIds], roles: [], parse: [] };

	if (reminder.mention && reminder.sendInOriginalChannel && !channel.isDMBased()) {
		const { mention } = reminder;
		if (mention === channel.guild.id) {
			// The id of the @everyone role is the same as the id of the guild
			tags.push('@everyone');
			allowedMentions.parse = ['everyone'];
		} else if (channel.guild.roles.cache.has(mention)) {
			tags.push(`<@&${ mention }>`);
			allowedMentions.roles = [mention];
		} else if (!receiverIds.includes(mention)) {
			tags.push(`<@${ mention }>`);
			allowedMentions.users = [...receiverIds, mention];
		}
	}

	// Don't reveal reminders that nobody else has seen, unless the owner decided to send it in the channel
	const isHidden = Boolean(reminder.isPrivate) && !reminder.sendInOriginalChannel;
	const presets = await getSnoozePresets(tags.length === 1 ? receiverIds : []);
	return channel.send({ ...createMessage(reminder, { ...options, tags, isHidden, presets, dueAt: reminder.reminderDate }), allowedMentions });
}

interface MessageOptions {
	tags?: string[];
	note?: string;
	isHidden?: boolean;
	isNag?: boolean;
	presets: SnoozePreset[];
	dueAt?: Date;
}

export function createMessage(reminder: CreateReminder, { tags = [], note = '', isHidden = false, isNag = false, presets, dueAt }: MessageOptions) {
	const content = isHidden ? 'Your private reminder is due!' : reminder.reminderContent || 'Reminder';

	const embed = EmbedBuilder.from(OriginalReminderEmbed)
		.setDescription(`### ⌛ ${ truncate(content, 1500) }`);
	if (dueAt) {
		const isPast = Date.now() - dueAt.getTime() > LATE_AFTER;
		const name = isNag ? '📅 Was due' : isPast ? '📅 Was due (sorry, I\'m late)' : '📅 Due';
		embed.addFields({ name, value: time(dueAt, isPast ? TimestampStyles.RelativeTime : TimestampStyles.LongDateTime), inline: true });
	}
	if (reminder.messageUrl && !isHidden) {
		embed.addFields({ name: '🔗 About', value: `[Jump to message](${ reminder.messageUrl })`, inline: true });
	}

	if (reminder.recurrence) {
		embed.addFields({ name: '🔁 Repeats', value: formatRecurrence(reminder.recurrence), inline: true });
	}

	return {
		// The content is what's visible in push notifications
		content: [`${ isNag ? '🔔 Still open:' : '⏰' } ${ truncate(content, 500) }`, tags.join(' '), note].filter(Boolean).join('\n'),
		embeds: [embed],
		components: deliveredReminderRows(reminder, presets),
		allowedMentions: { parse: [] },
	} satisfies MessageCreateOptions;
}
