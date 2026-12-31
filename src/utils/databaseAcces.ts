import { Filter, MongoClient, UpdateFilter } from 'mongodb';
import { config } from '../config';
import { QueryCache } from './cache';
import { MAX_ITEMS_PER_PAGE, MAX_RECEIVERS } from './constants';
import { EARLY_WINDOW_MS, EarlyFields, MAX_EARLY_MINUTES } from './early';
import { minutesToMs } from './functions';
import { CreateReminder, Feedback, GuildSettings, ListFilter, Nag, ParsedReminder, SentMessage, UserSettings } from './DBTypes';

export const dbName = !config.isDev ? 'Chronos' : 'Chronos-Dev';
export const collectionNameReminders = 'reminders';
export const collectionNameUsers = 'users';
export const collectionNameGuilds = 'guilds';
export const collectionNameFeedback = 'feedback';

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const dbClient = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });

const database = dbClient.db(dbName);
const reminderCollection = database.collection<CreateReminder>(collectionNameReminders);
const userCollection = database.collection<UserSettings>(collectionNameUsers);
const guildCollection = database.collection<GuildSettings>(collectionNameGuilds);
const feedbackCollection = database.collection<Feedback>(collectionNameFeedback);

const activeReminders = new QueryCache(userId => reminderCollection.find(
	{ receiverIds: userId, isComplete: false },
	{ sort: { reminderDate: 'asc' } },
).toArray(), 60_000);
const userSettings = new QueryCache(userId => userCollection.findOne({ _id: userId }), 10 * 60_000);
const guildSettings = new QueryCache(async (guildId): Promise<GuildSettings> => await guildCollection.findOne({ _id: guildId }) ?? { _id: guildId }, 10 * 60_000);

async function changeReminders<T>(change: Promise<T>) {
	try {
		return await change;
	} finally {
		activeReminders.clear();
	}
}

async function changeUser<T>(userId: string, change: Promise<T>) {
	try {
		return await change;
	} finally {
		userSettings.delete(userId);
	}
}

export async function connectDatabase() {
	await dbClient.connect();
	await database.command({ ping: 1 });
	await reminderCollection.createIndexes([
		{ key: { isComplete: 1, reminderDate: 1 } },
		{ key: { receiverIds: 1, isComplete: 1, reminderDate: 1 } },
		{ key: { channelId: 1, isComplete: 1, reminderDate: 1 } },
		{ key: { 'nag.nextAt': 1 }, sparse: true },
		{ key: { mention: 1 }, sparse: true },
	]);
	await userCollection.createIndex({ 'summary.nextAt': 1 }, { sparse: true });
	await feedbackCollection.createIndex({ userId: 1, createdAt: 1 });
	// list of all user ids, before v2.3.1
	await database.collection<{ _id: string }>('metrics').deleteOne({ _id: 'userbase' });
}

export async function closeDatabase() {
	await dbClient.close();
}

export async function createReminder(reminder: CreateReminder): Promise<string> {
	const result = await changeReminders(reminderCollection.insertOne(reminder));
	return result.insertedId;
}

export async function deleteReminder(id: string) {
	await changeReminders(reminderCollection.deleteOne({ _id: id }));
}

export async function deleteOldReminders(now = new Date()) {
	return reminderCollection.deleteMany({
		isComplete: true,
		$or: [
			{ completedAt: { $lte: new Date(now.getTime() - RETENTION_MS) } },
			// completed before v2
			{ completedAt: { $exists: false } },
		],
	});
}

export async function findDueReminders(now = new Date()) {
	return reminderCollection.find({ reminderDate: { $lte: now }, isComplete: false }, { sort: { reminderDate: 'asc' } }).toArray();
}

export async function findReminderById(id: string) {
	return reminderCollection.findOne({ _id: id });
}

export async function setReminderDone({ _id, reminderDate }: CreateReminder, nag?: Nag) {
	await changeReminders(reminderCollection.updateOne(
		{ _id, reminderDate, isComplete: false },
		{ $set: { isComplete: true, completedAt: new Date(), ...(nag && { nag }) } },
	));
}

export async function rescheduleReminder(reminder: CreateReminder, nextDate: Date, nag?: Nag) {
	await changeReminders(reminderCollection.updateOne(
		{ _id: reminder._id, isComplete: false, reminderDate: reminder.reminderDate },
		{ $set: { reminderDate: nextDate, ...(nag && { nag }) }, $unset: { deliveredTo: '' } },
	));
}

export async function findDueEarlyReminders(now = new Date()) {
	const earlyMs = { $multiply: ['$earlyMinutes', minutesToMs(1)] };
	return reminderCollection.find({
		isComplete: false,
		earlyMinutes: { $exists: true },
		reminderDate: { $gt: now, $lte: new Date(now.getTime() + minutesToMs(MAX_EARLY_MINUTES)) },
		$expr: { $and: [
			{ $lte: ['$reminderDate', { $add: [now, earlyMs] }] },
			{ $gt: ['$reminderDate', { $add: [new Date(now.getTime() - EARLY_WINDOW_MS), earlyMs] }] },
			{ $ne: ['$reminderDate', '$earlySentFor'] },
		] },
	}).toArray();
}

export async function claimEarlyReminder({ _id, reminderDate }: CreateReminder) {
	const result = await reminderCollection.updateOne({ _id, reminderDate, isComplete: false, earlySentFor: { $ne: reminderDate } }, { $set: { earlySentFor: reminderDate } });
	return result.modifiedCount > 0;
}

export async function releaseEarlyReminder({ _id, reminderDate }: CreateReminder) {
	await reminderCollection.updateOne({ _id, earlySentFor: reminderDate }, { $unset: { earlySentFor: '' } });
}

export async function setEarlyReminder(id: string, userId: string, early: EarlyFields) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		early.earlyMinutes ? { $set: early, ...(!early.earlySentFor && { $unset: { earlySentFor: '' } }) } : { $unset: { earlyMinutes: '', earlySentFor: '' } },
		{ returnDocument: 'after' },
	));
}

export async function findDueNags(now = new Date()) {
	return reminderCollection.find({ 'nag.nextAt': { $lte: now } }).toArray();
}

export async function advanceNag(id: string, nag: Nag, nextAt?: Date) {
	const result = await reminderCollection.updateOne(
		{ _id: id, 'nag.nextAt': nag.nextAt },
		nextAt ? { $set: { 'nag.nextAt': nextAt }, $inc: { 'nag.count': 1 } } : { $unset: { nag: '' } },
	);
	return result.modifiedCount > 0;
}

export async function saveNagMessages(id: string, dueAt: Date, messages: Nag['messages']) {
	await reminderCollection.updateOne({ _id: id, 'nag.dueAt': dueAt }, { $set: { 'nag.messages': messages } });
}

export async function acknowledgeNag(id: string, userIds: string[]) {
	await reminderCollection.updateOne({ _id: id, 'nag.pending': { $in: userIds } }, [
		{ $set: { 'nag.pending': { $setDifference: ['$nag.pending', userIds] } } },
		{ $set: { nag: { $cond: [{ $eq: ['$nag.pending', []] }, '$$REMOVE', '$nag'] } } },
	]);
}

export async function resumeNag(id: string, nag: Nag, messageKey: string, message: SentMessage) {
	const result = await reminderCollection.updateOne(
		{ _id: id, nag: { $exists: true } },
		{ $addToSet: { 'nag.pending': { $each: nag.pending } }, $set: { [`nag.messages.${ messageKey }`]: message } },
	);
	if (result.matchedCount === 0) await reminderCollection.updateOne({ _id: id }, { $set: { nag: { ...nag, messages: { [messageKey]: message } } } });
}

export async function addDeliveredReceivers({ _id, reminderDate }: CreateReminder, userIds: string[]) {
	await reminderCollection.updateOne({ _id, reminderDate }, { $addToSet: { deliveredTo: { $each: userIds } } });
}

// owner is the first receiver
const activeAndOwnedBy = (id: string, userId: string): Filter<CreateReminder> => ({ _id: id, 'receiverIds.0': userId, isComplete: false });

export async function cancelOwnedReminder(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		{ $set: { isComplete: true, isCanceled: true, completedAt: new Date() }, $unset: { nag: '' } },
		{ returnDocument: 'after' },
	));
}

export async function cancelAsModerator(id: string, channelId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ _id: id, channelId, sendInOriginalChannel: true, $or: [{ isComplete: false }, { nag: { $exists: true } }] },
		{ $set: { isComplete: true, isCanceled: true, isModerated: true, completedAt: new Date() }, $unset: { nag: '' } },
		{ returnDocument: 'after' },
	));
}

export async function restoreReminder(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ _id: id, 'receiverIds.0': userId, isCanceled: true, isModerated: { $ne: true }, reminderDate: { $gt: new Date() } },
		{ $set: { isComplete: false }, $unset: { isCanceled: '', completedAt: '' } },
		{ returnDocument: 'after' },
	));
}

export async function updateReminder(id: string, userId: string, changes: ParsedReminder, early?: EarlyFields) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		{
			$set: {
				reminderContent: changes.reminderContent, reminderDate: changes.reminderDate,
				...(changes.recurrence && { recurrence: changes.recurrence }), ...(changes.timezone && { timezone: changes.timezone }), ...early,
			},
			$unset: {
				deliveredTo: '', ...(!changes.recurrence && { recurrence: '' }), ...(!changes.timezone && { timezone: '' }),
				...(early && !early.earlyMinutes && { earlyMinutes: '' }), ...(early && !early.earlySentFor && { earlySentFor: '' }),
			},
		},
		{ returnDocument: 'after' },
	));
}

export async function toggleReminderDelivery(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		[{ $set: { sendInOriginalChannel: { $not: ['$sendInOriginalChannel'] } } }],
		{ returnDocument: 'after' },
	));
}

export async function moveReminders(userId: string, moves: { reminder: CreateReminder, changes: Pick<CreateReminder, 'reminderDate' | 'recurrence' | 'timezone'> }[]) {
	const moved = await changeReminders(Promise.all(moves.map(({ reminder, changes }) => reminderCollection.findOneAndUpdate(
		{ ...activeAndOwnedBy(reminder._id, userId), reminderDate: reminder.reminderDate },
		{ $set: changes, $unset: { deliveredTo: '' } },
		{ returnDocument: 'after' },
	))));
	return moved.filter(reminder => reminder !== null);
}

export async function toggleUntilDone(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		[{ $set: { untilDone: { $not: ['$untilDone'] } } }, { $unset: 'nag' }],
		{ returnDocument: 'after' },
	));
}

export async function skipOccurrence({ _id, reminderDate }: CreateReminder, userId: string, nextDate: Date) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ ...activeAndOwnedBy(_id, userId), reminderDate },
		{ $set: { reminderDate: nextDate }, $unset: { deliveredTo: '' } },
		{ returnDocument: 'after' },
	));
}

export async function addReceiverToReminder(id: string, receiverId: string, switchToChannel = false) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ _id: id, isComplete: false, receiverIds: { $ne: receiverId }, [`receiverIds.${ MAX_RECEIVERS - 1 }`]: { $exists: false } },
		{
			$addToSet: { receiverIds: receiverId },
			...(switchToChannel && { $set: { sendInOriginalChannel: true } }),
		},
		{ returnDocument: 'after' },
	));
}

export async function removeMention(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ _id: id, mention: userId, receiverIds: { $ne: userId } },
		{ $unset: { mention: '' } },
		{ returnDocument: 'after' },
	));
}

export async function removeUserFromReminder(id: string, userId: string) {
	const filter: Filter<CreateReminder> = { _id: id, isComplete: false, receiverIds: userId, 'receiverIds.0': { $ne: userId } };
	// otherwise they'd still be mentioned after leaving
	await reminderCollection.updateOne({ ...filter, mention: userId }, { $unset: { mention: '' } });
	return changeReminders(reminderCollection.findOneAndUpdate(
		filter,
		{ $pull: { receiverIds: userId, 'nag.pending': userId } },
		{ returnDocument: 'after' },
	));
}

export async function getAllUserReminders(id: string) {
	return activeReminders.get(id);
}

export async function getRecentReminders(userId: string, limit: number) {
	return reminderCollection.find({ receiverIds: userId, isComplete: true, completedAt: { $exists: true } }, { sort: { completedAt: 'desc' }, limit }).toArray();
}

export async function getGlobalActiveDocuments() {
	return reminderCollection.countDocuments({ isComplete: false });
}

function getPage(requestedPage: number, total: number) {
	const maxPages = Math.max(1, Math.ceil(total / MAX_ITEMS_PER_PAGE));
	return { page: Math.min(Math.max(1, requestedPage), maxPages), maxPages, total };
}

export async function getChannelRemindersPage(channelIds: string[], requestedPage: number) {
	const filter: Filter<CreateReminder> = { channelId: { $in: channelIds }, isComplete: false, sendInOriginalChannel: true };
	const pages = getPage(requestedPage, await reminderCollection.countDocuments(filter));
	const reminders = await reminderCollection.find(filter, { sort: { reminderDate: 'asc', _id: 'asc' }, skip: (pages.page - 1) * MAX_ITEMS_PER_PAGE, limit: MAX_ITEMS_PER_PAGE }).toArray();
	return { ...pages, reminders };
}

export async function getUserRemindersPage(pageIndex: number, userId: string, filter?: ListFilter) {
	const all = await getAllUserReminders(userId);
	const matches = all.map((reminder, i) => ({ reminder, number: i + 1 }))
		.filter(({ reminder }) => !filter || reminder.sendInOriginalChannel === (filter === 'channel'));
	const { page, maxPages, total } = getPage(pageIndex, matches.length);

	const items = matches.slice((page - 1) * MAX_ITEMS_PER_PAGE, page * MAX_ITEMS_PER_PAGE);
	return { reminders: items.map(({ reminder }) => reminder), numbers: items.map(({ number }) => number), page, maxPages, total, hidden: all.length - total };
}

export async function addFeedback(feedback: Feedback) {
	await feedbackCollection.insertOne(feedback);
}

export async function countFeedback(userId: string, since: Date) {
	return feedbackCollection.countDocuments({ userId, createdAt: { $gt: since } });
}

export async function getUserData(userId: string) {
	const [reminders, shared, joined, feedback, settings] = await Promise.all([
		reminderCollection.countDocuments({ receiverIds: userId, 'receiverIds.0': userId }),
		reminderCollection.countDocuments({ receiverIds: userId, 'receiverIds.0': userId, 'receiverIds.1': { $exists: true }, isCanceled: { $ne: true } }),
		reminderCollection.countDocuments({ 'receiverIds.0': { $ne: userId }, $or: [{ receiverIds: userId }, { mention: userId }] }),
		feedbackCollection.countDocuments({ userId }),
		getUserSettings(userId),
	]);
	return { reminders, shared, joined, feedback, settings };
}

async function removeFromReminders(userId: string) {
	await reminderCollection.updateMany({ mention: userId }, { $unset: { mention: '' } });
	// next receiver becomes the owner
	await reminderCollection.updateMany(
		{ receiverIds: userId, 'receiverIds.1': { $exists: true }, $or: [{ isCanceled: { $ne: true } }, { 'receiverIds.0': { $ne: userId } }] },
		{ $pull: { receiverIds: userId, deliveredTo: userId, 'nag.pending': userId }, $unset: { [`nag.messages.${ userId }`]: '' } },
	);
	await reminderCollection.deleteMany({ receiverIds: userId });
}

export async function deleteUserData(userId: string) {
	await changeReminders(removeFromReminders(userId));
	await Promise.all([
		changeUser(userId, userCollection.deleteOne({ _id: userId })),
		feedbackCollection.deleteMany({ userId }),
	]);
}

// users with settings or an own reminder, counted on demand so no additional user ids are saved
export async function getUserbaseSize() {
	const [result] = await userCollection.aggregate<{ count: number }>([
		{ $project: { _id: 1 } },
		{ $unionWith: { coll: collectionNameReminders, pipeline: [{ $project: { _id: { $arrayElemAt: ['$receiverIds', 0] } } }] } },
		{ $group: { _id: '$_id' } },
		{ $count: 'count' },
	]).toArray();
	return result?.count ?? 0;
}

export async function getUserSettings(userId: string) {
	return userSettings.get(userId);
}

export async function updateUserSettings(userId: string, changes: Partial<Omit<UserSettings, '_id'>>) {
	await changeUser(userId, userCollection.updateOne({ _id: userId }, { $set: changes }, { upsert: true }));
}

export async function resetCanReceiveDMs(userId: string) {
	await changeUser(userId, userCollection.updateOne({ _id: userId, canReceiveDMs: true }, { $unset: { canReceiveDMs: '' } }));
}

export async function disableSummary(userId: string) {
	const result = await changeUser(userId, userCollection.updateOne({ _id: userId, summary: { $exists: true } }, { $unset: { summary: '' } }));
	return result.modifiedCount > 0;
}

export async function findDueSummaries(now = new Date()) {
	return userCollection.find({ 'summary.nextAt': { $lte: now } }).toArray();
}

export async function rescheduleSummary(userId: string, currentDate: Date, nextDate: Date) {
	const result = await changeUser(userId, userCollection.updateOne({ _id: userId, 'summary.nextAt': currentDate }, { $set: { 'summary.nextAt': nextDate } }));
	return result.modifiedCount > 0;
}

export async function getGuildSettings(guildId: string): Promise<GuildSettings> {
	return guildSettings.get(guildId);
}

export async function updateGuildSettings(guildId: string, changes: Partial<Omit<GuildSettings, '_id'>>) {
	const entries = Object.entries(changes);
	const changed = entries.filter(([, value]) => value !== undefined);
	const removed = entries.filter(([, value]) => value === undefined).map(([key]) => [key, '' as const]);
	if (entries.length === 0) return;

	// MongoDB 4.4 rejects empty operators
	const update: UpdateFilter<GuildSettings> = {
		...(changed.length > 0 && { $set: Object.fromEntries(changed) }),
		...(removed.length > 0 && { $unset: Object.fromEntries(removed) }),
	};
	try {
		await guildCollection.updateOne({ _id: guildId }, update, { upsert: true });
	} finally {
		guildSettings.delete(guildId);
	}
}

export async function deleteGuildSettings(guildId: string) {
	try {
		await guildCollection.deleteOne({ _id: guildId });
	} finally {
		guildSettings.delete(guildId);
	}
}

// needs the servers of all shards
export async function deleteOtherGuildSettings(guildIds: string[]) {
	try {
		return await guildCollection.deleteMany({ _id: { $nin: guildIds } });
	} finally {
		guildSettings.clear();
	}
}
