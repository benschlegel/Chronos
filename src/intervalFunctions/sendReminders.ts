import { Client, EmbedBuilder, Message, MessageCreateOptions, PermissionFlagsBits, TimestampStyles, time } from 'discord.js';
import { buttonRow, deliveredReminderRows, manageButton } from '../components/buttons';
import { reminderHeading } from '../components/layout';
import { reminderTimeGauge, sentReminderAmountGauge } from '../monitoring/prometheus';
import { addDeliveredReceivers, findDueReminders, rescheduleReminder, resetCanReceiveDMs, setReminderDone } from '../utils/databaseAcces';
import { accentColor, DEFAULT_REMINDER_CONTENT } from '../utils/constants';
import { CreateReminder, Nag, SentMessage } from '../utils/DBTypes';
import { hoursToMs, minutesToMs, stringify, truncate } from '../utils/functions';
import { logDebug, logError, logWarn } from '../utils/logHelpers';
import { formatRecurrence, getNextOccurrence } from '../utils/recurrence';
import { isPermanentError } from '../utils/reminders';
import { getSnoozePresets, SnoozePreset } from '../utils/snooze';
import { formatTimeUntil } from '../utils/time';
import { NAG_INTERVAL } from './sendNags';

const RETRY_DELAY = minutesToMs(1);
const GIVE_UP_AFTER = hoursToMs(24);
const LATE_AFTER = minutesToMs(5);
const MAX_PREVIEW_LENGTH = 150;
const MAX_MESSAGE_LENGTH = 2000;

interface Progress {
	date: number;
	nextAttempt: number;
	firstFailedAt?: number;
	deliveredTo: Set<string>;
	// by user id or "channel"
	messages: Record<string, SentMessage>;
	isDelivered: boolean;
}

const progress = new Map<string, Progress>();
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

export async function sendReminders(client: Client) {
	const reminders = await claimDueReminders();
	if (reminders.length === 0) return;

	logDebug(`msg="sending ${ reminders.length } reminder(s) now."`);
	sentReminderAmountGauge.set(reminders.length);
	const endSend = reminderTimeGauge.startTimer({ send: 'send' });
	await Promise.all(reminders.map(async reminder => {
		await processReminder(client, reminder);
		inFlight.delete(reminder._id);
	}));
	endSend();
}

async function claimDueReminders(): Promise<CreateReminder[]> {
	if (isSearching) return [];
	isSearching = true;
	try {
		const alreadyClaimed = new Set(inFlight);
		const endFind = reminderTimeGauge.startTimer({ find: 'find' });
		const dueReminders = await findDueReminders();
		endFind();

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
		if (current.deliveredTo.size > 0) await saveDelivered(reminder, current.deliveredTo);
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
	deliveredTo: Set<string>;
	messages: Record<string, SentMessage>;
	onDelivered?: () => Promise<void>;
	isNag?: boolean;
	isEarly?: boolean;
}

const toSentMessage = ({ channelId, id }: Message): SentMessage => ({ channelId, messageId: id });

export async function deliverReminder(client: Client, reminder: CreateReminder, { deliveredTo, messages, onDelivered, isNag, isEarly }: Delivery): Promise<boolean> {
	let note = '';
	if (reminder.sendInOriginalChannel) {
		try {
			messages.channel = toSentMessage(await sendInChannel(client, reminder, reminder.receiverIds, { isNag, isEarly }));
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
			messages[receiverId] = toSentMessage(await client.users.send(receiverId, createMessage(reminder, { note, presets, isNag, isEarly, dueAt: getDueDate(reminder, isNag) })));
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

	if (unreachable.length > 0 && !reminder.sendInOriginalChannel && reminder.guildId !== null) {
		try {
			const origin = { ...reminder, channelId: reminder.originChannelId ?? reminder.channelId };
			messages.channel = toSentMessage(await sendInChannel(client, origin, unreachable, { note: '-# I couldn\'t send you a DM, please check your privacy settings.', isNag, isEarly }));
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

const getDueDate = ({ nag, reminderDate }: CreateReminder, isNag = false) => isNag && nag ? nag.dueAt : reminderDate;

async function sendInChannel(client: Client, reminder: CreateReminder, receiverIds: string[], options: Pick<MessageOptions, 'note' | 'isNag' | 'isEarly'>) {
	const channel = await client.channels.fetch(reminder.channelId);
	if (!channel?.isSendable()) throw new Error('channel does not support messages');

	const tags = receiverIds.map(id => `<@${ id }>`);
	let hasMentionedUser = false;
	const allowedMentions: NonNullable<MessageCreateOptions['allowedMentions']> = { users: [...receiverIds], roles: [], parse: [] };

	if (reminder.mention && reminder.sendInOriginalChannel && !channel.isDMBased()) {
		const { mention } = reminder;
		if (mention === channel.guild.id) {
			// same id as the server
			tags.push('@everyone');
			allowedMentions.parse = ['everyone'];
		} else if (channel.guild.roles.cache.has(mention)) {
			tags.push(`<@&${ mention }>`);
			allowedMentions.roles = [mention];
		} else if (!receiverIds.includes(mention)) {
			tags.push(`<@${ mention }>`);
			allowedMentions.users = [...receiverIds, mention];
			hasMentionedUser = true;
		}
	}

	const isHidden = Boolean(reminder.isPrivate) && !reminder.sendInOriginalChannel;
	const canEmbed = channel.isDMBased() || (channel.permissionsFor(channel.client.user)?.has(PermissionFlagsBits.EmbedLinks) ?? true);
	const presets = tags.length === 1 ? await getSnoozePresets(receiverIds) : undefined;
	return channel.send({ ...createMessage(reminder, { ...options, tags, isHidden, presets, canEmbed, hasMentionedUser, dueAt: getDueDate(reminder, options.isNag) }), allowedMentions });
}

interface MessageOptions {
	tags?: string[];
	note?: string;
	isHidden?: boolean;
	isNag?: boolean;
	isEarly?: boolean;
	canEmbed?: boolean;
	// someone who doesn't take part
	hasMentionedUser?: boolean;
	presets?: SnoozePreset[];
	dueAt?: Date;
}

function describeNext({ recurrence, reminderDate, isComplete }: CreateReminder) {
	if (!recurrence || isComplete) return '';
	const now = new Date();
	const next = reminderDate > now ? reminderDate : getNextOccurrence(recurrence, now);
	return next ? ` · next ${ time(next, TimestampStyles.ShortDateTime) }` : ' · this was the last time';
}

export function createMessage(reminder: CreateReminder, { tags = [], note = '', isHidden = false, isNag = false, isEarly = false, canEmbed = true, hasMentionedUser = false, presets, dueAt }: MessageOptions) {
	const text = isHidden ? `Your private reminder is due${ isEarly ? ' soon' : '' }!` : reminder.reminderContent || DEFAULT_REMINDER_CONTENT;
	const hasText = !isHidden && text !== DEFAULT_REMINDER_CONTENT;
	const details: string[] = [];
	if (dueAt) {
		const isLate = !isNag && Date.now() - dueAt.getTime() > LATE_AFTER;
		details.push(`📅 ${ isNag || isLate ? 'Was due' : 'Due' } ${ time(dueAt, TimestampStyles.ShortDateTime) }${ isLate ? ' (sorry, I\'m late)' : '' }`);
	}
	if (reminder.recurrence) details.push(`🔁 Repeats ${ formatRecurrence(reminder.recurrence) }${ isEarly ? '' : describeNext(reminder) }`);
	if (reminder.untilDone && !isNag) details.push('🔔 Reminds again until it\'s done');
	if (reminder.messageUrl && !isHidden) details.push(`🔗 [Jump to message](${ reminder.messageUrl })`);

	const remaining = formatTimeUntil(reminder.reminderDate);
	const label = isEarly ? `Due ${ remaining }` : isNag ? 'Still open' : 'Reminder';
	const footer = [...(canEmbed ? [] : details), tags.join(' '), note].filter(Boolean).join('\n');
	const preview = canEmbed
		? truncate(text.replace(/\s+/g, ' '), MAX_PREVIEW_LENGTH)
		: truncate(text, MAX_MESSAGE_LENGTH - footer.length - `${ label }: \n`.length);
	const summary = hasText ? `${ label }: ${ preview }` : isHidden ? preview : `Your reminder is due${ isEarly ? ` ${ remaining }` : '' }!`;
	const heading = reminderHeading(isEarly ? '⏱️' : isNag ? '🔔' : '⏰', isHidden ? 'Private reminder' : text);
	return {
		content: [summary, footer].filter(Boolean).join('\n'),
		embeds: canEmbed ? [new EmbedBuilder().setColor(accentColor).setDescription([heading, ...details].join('\n'))] : [],
		components: isEarly ? [buttonRow(manageButton(reminder._id, 'Edit or cancel').setEmoji('✏️'))] : deliveredReminderRows(reminder, presets, hasMentionedUser),
		allowedMentions: { parse: [] },
	} satisfies MessageCreateOptions;
}
