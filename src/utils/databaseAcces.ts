import { Filter, MongoClient, UpdateFilter, WithId } from 'mongodb';
import { config } from '../config';
import { QueryCache } from './cache';
import { MAX_ITEMS_PER_PAGE, MAX_RECEIVERS } from './constants';
import { CreateReminder, GuildSettings, Nag, ParsedReminder, SentMessage, Userbase, UserSettings } from './DBTypes';

export const dbName = !config.isDev ? 'Chronos' : 'Chronos-Dev';
export const collectionNameReminders = 'reminders';
export const collectionNameMetrics = 'metrics';
export const collectionNameUsers = 'users';
export const collectionNameGuilds = 'guilds';
const userbaseID = 'userbase';

// How long finished reminders are kept, so they can still be snoozed or restored
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const dbClient = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });

const database = dbClient.db(dbName);
const reminderCollection = database.collection<CreateReminder>(collectionNameReminders);
const metricCollection = database.collection<Userbase>(collectionNameMetrics);
const userCollection = database.collection<UserSettings>(collectionNameUsers);
const guildCollection = database.collection<GuildSettings>(collectionNameGuilds);

const activeReminders = new QueryCache(userId => reminderCollection.find(
	{ receiverIds: userId, isComplete: false },
	{ sort: { reminderDate: 'asc' } },
).toArray(), 60_000);
const userSettings = new QueryCache(userId => userCollection.findOne({ _id: userId }), 10 * 60_000);
const guildSettings = new QueryCache(async (guildId): Promise<GuildSettings> => await guildCollection.findOne({ _id: guildId }) ?? { _id: guildId }, 10 * 60_000);

/**
 * Has to be used for everything that changes what users see in their lists.
 * Reminders can have many receivers, so all lists are loaded again instead of finding out which ones changed.
 */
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

/**
 * Connects to the database, throws if it can't be reached
 */
export async function connectDatabase() {
	await dbClient.connect();
	await database.command({ ping: 1 });
	await reminderCollection.createIndexes([
		{ key: { isComplete: 1, reminderDate: 1 } },
		{ key: { receiverIds: 1, isComplete: 1, reminderDate: 1 } },
		{ key: { 'nag.nextAt': 1 }, sparse: true },
	]);
	await userCollection.createIndex({ 'summary.nextAt': 1 }, { sparse: true });
}

export async function closeDatabase() {
	await dbClient.close();
}

export async function createReminder(reminder: CreateReminder): Promise<string> {
	const result = await changeReminders(reminderCollection.insertOne(reminder));
	return result.insertedId;
}

/**
 * Deletes a reminder that couldn't be confirmed to the user
 */
export async function deleteReminder(id: string) {
	await changeReminders(reminderCollection.deleteOne({ _id: id }));
}

/**
 * Deletes reminders that were completed a while ago
 */
export async function deleteOldReminders(now = new Date()) {
	return reminderCollection.deleteMany({
		isComplete: true,
		$or: [
			{ completedAt: { $lte: new Date(now.getTime() - RETENTION_MS) } },
			// Completed before v2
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

/**
 * Completes a reminder, unless it was moved to another date while it was being sent
 */
export async function setReminderDone({ _id, reminderDate }: CreateReminder, nag?: Nag) {
	await changeReminders(reminderCollection.updateOne(
		{ _id, reminderDate },
		{ $set: { isComplete: true, completedAt: new Date(), ...(nag && { nag }) } },
	));
}

/**
 * Sets the next date of a recurring reminder, unless it was changed while it was being sent
 */
export async function rescheduleReminder(reminder: CreateReminder, nextDate: Date, nag?: Nag) {
	await changeReminders(reminderCollection.updateOne(
		{ _id: reminder._id, isComplete: false, reminderDate: reminder.reminderDate },
		{ $set: { reminderDate: nextDate, ...(nag && { nag }) }, $unset: { deliveredTo: '' } },
	));
}

/**
 * Finds reminders that nobody marked as done for a while
 */
export async function findDueNags(now = new Date()) {
	return reminderCollection.find({ 'nag.nextAt': { $lte: now } }).toArray();
}

/**
 * Has to be called before reminding someone again, so it can't happen twice
 * @param nextAt undefined if this is the last time
 * @returns false if it's not necessary anymore
 */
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

/**
 * Stops reminding users of something they've already seen
 */
export async function acknowledgeNag(id: string, userIds: string[]) {
	await reminderCollection.updateOne({ _id: id, 'nag.pending': { $in: userIds } }, [
		{ $set: { 'nag.pending': { $setDifference: ['$nag.pending', userIds] } } },
		{ $set: { nag: { $cond: [{ $eq: ['$nag.pending', []] }, '$$REMOVE', '$nag'] } } },
	]);
}

/**
 * Starts reminding users again, after they took back that they're done
 */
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

// The user is the owner, if they are the first entry in the receivers array
const activeAndOwnedBy = (id: string, userId: string): Filter<CreateReminder> => ({ _id: id, 'receiverIds.0': userId, isComplete: false });

/**
 * The following functions return the updated reminder,
 * or null if the reminder isn't active anymore or the user isn't allowed to change it
 */
export async function cancelOwnedReminder(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		{ $set: { isComplete: true, isCanceled: true, completedAt: new Date() }, $unset: { nag: '' } },
		{ returnDocument: 'after' },
	));
}

export async function restoreReminder(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ _id: id, 'receiverIds.0': userId, isCanceled: true, reminderDate: { $gt: new Date() } },
		{ $set: { isComplete: false }, $unset: { isCanceled: '', completedAt: '' } },
		{ returnDocument: 'after' },
	));
}

export async function updateReminder(id: string, userId: string, changes: ParsedReminder) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		{
			$set: { reminderContent: changes.reminderContent, reminderDate: changes.reminderDate, ...(changes.recurrence && { recurrence: changes.recurrence }) },
			$unset: { deliveredTo: '', ...(!changes.recurrence && { recurrence: '' }) },
		},
		{ returnDocument: 'after' },
	));
}

/**
 * Updates the 'sendInOriginalChannel' attribute
 * e.g. {sendInOriginalChannel: true} => {sendInOriginalChannel: false}
 */
export async function toggleReminderDelivery(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		[{ $set: { sendInOriginalChannel: { $not: ['$sendInOriginalChannel'] } } }],
		{ returnDocument: 'after' },
	));
}

/**
 * Changes whether the reminder is sent again until it's done
 */
export async function toggleUntilDone(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		[{ $set: { untilDone: { $not: ['$untilDone'] } } }, { $unset: 'nag' }],
		{ returnDocument: 'after' },
	));
}

/**
 * Moves a recurring reminder to a later occurrence, unless it was changed in the meantime
 */
export async function skipOccurrence({ _id, reminderDate }: CreateReminder, userId: string, nextDate: Date) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ ...activeAndOwnedBy(_id, userId), reminderDate },
		{ $set: { reminderDate: nextDate }, $unset: { deliveredTo: '' } },
		{ returnDocument: 'after' },
	));
}

/**
 * @param switchToChannel also send the reminder in the channel from now on, otherwise the delivery stays the same
 */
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

export async function removeUserFromReminder(id: string, userId: string) {
	return changeReminders(reminderCollection.findOneAndUpdate(
		{ _id: id, isComplete: false, receiverIds: userId, 'receiverIds.0': { $ne: userId } },
		{ $pull: { receiverIds: userId, 'nag.pending': userId } },
		{ returnDocument: 'after' },
	));
}

/**
 * Gets all active reminders for a specified user
 * @param id id of the user
 * @return array of all found reminders for the specified user
 */
export async function getAllUserReminders(id: string) {
	return activeReminders.get(id);
}

/**
 * Gets reminders of a user that were sent or canceled in the last days, starting with the latest
 */
export async function getRecentReminders(userId: string, limit: number) {
	return reminderCollection.find({ receiverIds: userId, isComplete: true, completedAt: { $exists: true } }, { sort: { completedAt: 'desc' }, limit }).toArray();
}

/**
 * Returns the amount of globally active documents
 */
export async function getGlobalActiveDocuments() {
	return reminderCollection.countDocuments({ isComplete: false });
}

/**
 * Get a page of all user reminders (used in /list-reminders, pagination)
 * @param pageIndex index of the page to get (starting at 1), gets clamped to the available pages
 * @param userId which user to get reminders
 */
export async function getUserRemindersPage(pageIndex: number, userId: string): Promise<{ reminders: WithId<CreateReminder>[], page: number, maxPages: number, total: number }> {
	const all = await getAllUserReminders(userId);
	const total = all.length;
	const maxPages = Math.max(1, Math.ceil(total / MAX_ITEMS_PER_PAGE));
	const page = Math.min(Math.max(1, pageIndex), maxPages);

	const reminders = all.slice((page - 1) * MAX_ITEMS_PER_PAGE, page * MAX_ITEMS_PER_PAGE);
	return { reminders, page, maxPages, total };
}

/**
 * Adds id to userbase
 * @param id new id to be added
 * @returns updated result (containing amount of changes)
 */
export async function addToUserbase(id: string) {
	return metricCollection.updateOne(
		{ _id: userbaseID },
		{ $addToSet: { ids: id } },
		{ upsert: true },
	);
}

export async function getUserbaseSize() {
	const userbase = await metricCollection.findOne({ _id: userbaseID });
	return userbase?.ids.length ?? 0;
}

/**
 * Returns the timezone a user picked via /timezone
 */
export async function getUserTimezone(userId: string) {
	return (await getUserSettings(userId))?.timezone;
}

export async function getUserSettings(userId: string) {
	return userSettings.get(userId);
}

export async function updateUserSettings(userId: string, changes: Partial<Omit<UserSettings, '_id'>>) {
	await changeUser(userId, userCollection.updateOne({ _id: userId }, { $set: changes }, { upsert: true }));
}

/**
 * Makes sure that it's checked again if the user is able to receive DMs
 */
export async function resetCanReceiveDMs(userId: string) {
	await changeUser(userId, userCollection.updateOne({ _id: userId, canReceiveDMs: true }, { $unset: { canReceiveDMs: '' } }));
}

/**
 * @returns false if the summary wasn't enabled
 */
export async function disableSummary(userId: string) {
	const result = await changeUser(userId, userCollection.updateOne({ _id: userId, summary: { $exists: true } }, { $unset: { summary: '' } }));
	return result.modifiedCount > 0;
}

export async function findDueSummaries(now = new Date()) {
	return userCollection.find({ 'summary.nextAt': { $lte: now } }).toArray();
}

/**
 * Sets the date of the next summary, unless the settings were changed in the meantime
 */
export async function rescheduleSummary(userId: string, currentDate: Date, nextDate: Date) {
	const result = await changeUser(userId, userCollection.updateOne({ _id: userId, 'summary.nextAt': currentDate }, { $set: { 'summary.nextAt': nextDate } }));
	return result.modifiedCount > 0;
}

export async function getGuildSettings(guildId: string): Promise<GuildSettings> {
	return guildSettings.get(guildId);
}

/**
 * Updates the settings of a server, undefined resets a setting
 */
export async function updateGuildSettings(guildId: string, changes: Partial<Omit<GuildSettings, '_id'>>) {
	const entries = Object.entries(changes);
	const changed = entries.filter(([, value]) => value !== undefined);
	const removed = entries.filter(([, value]) => value === undefined).map(([key]) => [key, '' as const]);
	if (entries.length === 0) return;

	// MongoDB 4.4 doesn't allow empty operators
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
