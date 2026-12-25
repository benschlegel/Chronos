import { Filter, MongoClient, UpdateFilter, WithId } from 'mongodb';
import { config } from '../config';
import { MAX_ITEMS_PER_PAGE, MAX_RECEIVERS } from './constants';
import { CreateReminder, GuildSettings, ParsedReminder, Userbase, UserSettings } from './DBTypes';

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

/**
 * Connects to the database, throws if it can't be reached
 */
export async function connectDatabase() {
	await dbClient.connect();
	await database.command({ ping: 1 });
	await reminderCollection.createIndexes([
		{ key: { isComplete: 1, reminderDate: 1 } },
		{ key: { receiverIds: 1, isComplete: 1, reminderDate: 1 } },
	]);
	await userCollection.createIndex({ 'summary.nextAt': 1 }, { sparse: true });
}

export async function closeDatabase() {
	await dbClient.close();
}

export async function createReminder(reminder: CreateReminder): Promise<string> {
	const result = await reminderCollection.insertOne(reminder);
	return result.insertedId;
}

/**
 * Deletes a reminder that couldn't be confirmed to the user
 */
export async function deleteReminder(id: string) {
	await reminderCollection.deleteOne({ _id: id });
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
export async function setReminderDone({ _id, reminderDate }: CreateReminder) {
	await reminderCollection.updateOne(
		{ _id, reminderDate },
		{ $set: { isComplete: true, completedAt: new Date() } },
	);
}

/**
 * Sets the next date of a recurring reminder, unless it was changed while it was being sent
 */
export async function rescheduleReminder(reminder: CreateReminder, nextDate: Date) {
	await reminderCollection.updateOne(
		{ _id: reminder._id, isComplete: false, reminderDate: reminder.reminderDate },
		{ $set: { reminderDate: nextDate }, $unset: { deliveredTo: '' } },
	);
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
	return reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		{ $set: { isComplete: true, isCanceled: true, completedAt: new Date() } },
		{ returnDocument: 'after' },
	);
}

export async function restoreReminder(id: string, userId: string) {
	return reminderCollection.findOneAndUpdate(
		{ _id: id, 'receiverIds.0': userId, isCanceled: true, reminderDate: { $gt: new Date() } },
		{ $set: { isComplete: false }, $unset: { isCanceled: '', completedAt: '' } },
		{ returnDocument: 'after' },
	);
}

export async function updateReminder(id: string, userId: string, changes: ParsedReminder) {
	return reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		{
			$set: { reminderContent: changes.reminderContent, reminderDate: changes.reminderDate, ...(changes.recurrence && { recurrence: changes.recurrence }) },
			$unset: { deliveredTo: '', ...(!changes.recurrence && { recurrence: '' }) },
		},
		{ returnDocument: 'after' },
	);
}

/**
 * Updates the 'sendInOriginalChannel' attribute
 * e.g. {sendInOriginalChannel: true} => {sendInOriginalChannel: false}
 */
export async function toggleReminderDelivery(id: string, userId: string) {
	return reminderCollection.findOneAndUpdate(
		activeAndOwnedBy(id, userId),
		[{ $set: { sendInOriginalChannel: { $not: ['$sendInOriginalChannel'] } } }],
		{ returnDocument: 'after' },
	);
}

/**
 * @param switchToChannel also send the reminder in the channel from now on, otherwise the delivery stays the same
 */
export async function addReceiverToReminder(id: string, receiverId: string, switchToChannel = false) {
	return reminderCollection.findOneAndUpdate(
		{ _id: id, isComplete: false, receiverIds: { $ne: receiverId }, [`receiverIds.${ MAX_RECEIVERS - 1 }`]: { $exists: false } },
		{
			$addToSet: { receiverIds: receiverId },
			...(switchToChannel && { $set: { sendInOriginalChannel: true } }),
		},
		{ returnDocument: 'after' },
	);
}

export async function removeUserFromReminder(id: string, userId: string) {
	return reminderCollection.findOneAndUpdate(
		{ _id: id, isComplete: false, receiverIds: userId, 'receiverIds.0': { $ne: userId } },
		{ $pull: { receiverIds: userId } },
		{ returnDocument: 'after' },
	);
}

/**
 * Gets all active reminders for a specified user
 * @param id id of the user
 * @return array of all found reminders for the specified user
 */
export async function getAllUserReminders(id: string) {
	return reminderCollection.find(
		{ receiverIds: id, isComplete: false },
		{ sort: { reminderDate: 'asc' } },
	).toArray();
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
	const filter = { receiverIds: userId, isComplete: false };
	const total = await reminderCollection.countDocuments(filter);
	const maxPages = Math.max(1, Math.ceil(total / MAX_ITEMS_PER_PAGE));
	const page = Math.min(Math.max(1, pageIndex), maxPages);

	const reminders = await reminderCollection
		.find(filter, { sort: { reminderDate: 'asc' } })
		.skip((page - 1) * MAX_ITEMS_PER_PAGE)
		.limit(MAX_ITEMS_PER_PAGE)
		.toArray();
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

// Autocomplete looks up the timezone on every key press
const timezoneCache = new Map<string, string | undefined>();

/**
 * Returns the timezone a user picked via /timezone
 */
export async function getUserTimezone(userId: string) {
	if (!timezoneCache.has(userId)) {
		const settings = await getUserSettings(userId);
		timezoneCache.set(userId, settings?.timezone);
	}
	return timezoneCache.get(userId);
}

export async function getUserSettings(userId: string) {
	return userCollection.findOne({ _id: userId });
}

export async function updateUserSettings(userId: string, changes: Partial<Omit<UserSettings, '_id'>>) {
	await userCollection.updateOne({ _id: userId }, { $set: changes }, { upsert: true });
	if (changes.timezone) timezoneCache.set(userId, changes.timezone);
}

/**
 * Makes sure that it's checked again if the user is able to receive DMs
 */
export async function resetCanReceiveDMs(userId: string) {
	await userCollection.updateOne({ _id: userId, canReceiveDMs: true }, { $unset: { canReceiveDMs: '' } });
}

/**
 * @returns false if the summary wasn't enabled
 */
export async function disableSummary(userId: string) {
	const result = await userCollection.updateOne({ _id: userId, summary: { $exists: true } }, { $unset: { summary: '' } });
	return result.modifiedCount > 0;
}

export async function findDueSummaries(now = new Date()) {
	return userCollection.find({ 'summary.nextAt': { $lte: now } }).toArray();
}

/**
 * Sets the date of the next summary, unless the settings were changed in the meantime
 */
export async function rescheduleSummary(userId: string, currentDate: Date, nextDate: Date) {
	const result = await userCollection.updateOne({ _id: userId, 'summary.nextAt': currentDate }, { $set: { 'summary.nextAt': nextDate } });
	return result.modifiedCount > 0;
}

export async function getGuildSettings(guildId: string): Promise<GuildSettings> {
	return await guildCollection.findOne({ _id: guildId }) ?? { _id: guildId };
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
	await guildCollection.updateOne({ _id: guildId }, update, { upsert: true });
}
