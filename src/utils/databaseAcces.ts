import { MongoClient, WithId } from 'mongodb';
import { MAX_ITEMS_PER_PAGE } from './functions';
import { CreateReminder, DummyCreateReminder, Userbase } from './DBTypes';

const REMINDER_TEST_CONTENT = 'TEST_DELETE';

let useDevDatabase = false;
if (globalThis.process.env.DEV && globalThis.process.env.DEV === 'true') {
	useDevDatabase = true;
}

const uri = globalThis.process.env.MONGO_URI;
const dbName = !useDevDatabase ? 'Chronos' : 'Chronos-Dev';
const collectionName = 'reminders';
const collectionNameMetrics = 'metrics';
const userbaseID = 'userbase';

// Use connect method to connect to the server
// TODO: import from separate file, separate file can then be mocked
// https://www.phind.com/search?cache=cwww4kaaa9n476dgueq935g7
// https://vitest.dev/api/vi.html#vi-stubenv
const dbClient = new MongoClient(uri);

const database = dbClient.db(dbName);
const reminderCollection = database.collection<CreateReminder>(collectionName);
const metricCollection = database.collection<Userbase>(collectionNameMetrics);

export async function createReminder(reminder: CreateReminder): Promise<string> {
	const result = await reminderCollection.insertOne(reminder);
	return result.insertedId;
}

/**
 * Deletes all reminders where `{isComplete: true}`
 */
export async function deleteOldReminders() {
	reminderCollection.deleteMany({ isComplete: true });
}

/**
 * Deletes all reminders by id
 * @param ids all reminder ids to be deleted
 * @returns DeleteResult
 */
export async function deleteReminders(ids: string[]) {
	return reminderCollection.deleteMany({ _id: { $in: ids } });
}

export async function findDueReminders() {
	// Get current timestamp
	const now = new Date();
	return await reminderCollection.find({ reminderDate: { $lte: now }, isComplete: false }).toArray();
}

export async function findReminderById(id: string) {
	return await reminderCollection.findOne({ _id: id });
}

export async function setRemindersDone(ids: string[]) {
	reminderCollection.updateMany(
		{ _id: { $in: ids } },
		{ $set: { isComplete: true } },
	);
}

export async function setReminderDone(id: string) {
	reminderCollection.updateOne(
		{ _id: id },
		{ $set: { isComplete: true } },
	);
}

export async function isUserReminderParticipant(reminderId: string, userId: string) {
	// Check if doc (by id) contains the user
	const doc = await reminderCollection.findOne(
		{ _id: reminderId, receiverIds: userId },
	);

	// Could be cleaner if count works on findOne
	if (!doc) {
		return false;
	} else {
		return true;
	}
}

export async function removeUserFromReminder(reminderId: string, userId: string) {
	await reminderCollection.updateOne(
		{ _id: reminderId },
		{ $pull: { receiverIds: userId } },
	);
}

// Could be reworked to check if [0] equals in queue condition and count results
export async function isUserReminderOwner(reminderId: string, userId: string) {
	const doc = await reminderCollection.findOne(
		{ _id: reminderId },
	);

	// user is the owner, if he is the first entry in receivers array
	return doc?.receiverIds[0] === userId;
}

export async function addReceiverToReminder(_id: string, receiverId: string) {
	// Find reminder by id and add receiver
	// Also switch sendInOriginalChannel to true as a default value, if there are multiple receivers
	const update = await reminderCollection.updateOne(
		{ _id: _id },
		{
			$addToSet: { receiverIds: receiverId },
			$set: { sendInOriginalChannel: true },
		});
	return update.modifiedCount;
}

/**
 * Adds id to userbase
 * @param id new id to be added
 * @returns updated result (containing amount of changes)
 */
export async function addToUserbase(id: string) {
	return metricCollection.updateOne(
		{ _id: userbaseID },
		{
			$addToSet: { ids: id },
		},
		{ upsert: true },
	);
}


export async function getUserbaseSize() {
	const aggregate = metricCollection.aggregate([
		{
			$project: {
				_id: 0,
				size: { $size: '$ids' },
			},
		},
	]);
	return aggregate;
}

export async function resetUserbase() {
	metricCollection.updateOne(
		{ _id: userbaseID },
		{
			$set: { ids: [] },
		},
		{ upsert: true },
	);
}

/**
 * Finds a document by id and updates the 'sendInOriginalChannel' attribute
 * e.g. {sendInOriginalChannel: true} => {sendInOriginalChannel: false}
 * @param id id of the document to toggle
 * @return returns the new value of 'sendInOriginalChannel'
 */
export async function findAndToggleDelivery(id: string) {
	const doc = await reminderCollection.findOne({ _id: id });
	const oldBool = doc?.sendInOriginalChannel;

	await reminderCollection.updateOne(
		{ _id: id },
		{ $set: { sendInOriginalChannel: !oldBool } },
	);
	return !oldBool;
}

/**
 * Gets all active reminders for a specified user
 * @param id id of the user
 * @return array of all found reminders for the specified user
 */
export async function getAllUserReminders(id: string) {
	return await reminderCollection.find(
		{ receiverIds: id, isComplete: false },
		{ sort: { reminderDate: 'asc' } },
	).toArray();
}

/**
 * Returns the amount of globally active documents
 */
export async function getGlobalActiveDocuments() {
	return await reminderCollection.countDocuments(
		{ isComplete: false },
	);
}

export async function allUserRemindersMax(id: string) {
	const totalReminderCount = await reminderCollection.countDocuments(
		{ receiverIds: id, isComplete: false },
	);

	const maxPages = Math.ceil(totalReminderCount / MAX_ITEMS_PER_PAGE);
	return maxPages;
}

/**
 * Get a page of all user reminders (used in /list-reminders, pagination)
 * @param pageIndex index of the page to get(starting at 1)
 * @param userId which user to get reminders
 * @returns all reminders on the specified page (or empty array if invalid index)
 */
export async function getallUserRemindersPage(pageIndex: number, userId: string): Promise<WithId<CreateReminder>[]> {
	const maxPages = await allUserRemindersMax(userId);
	if (pageIndex < 1 || pageIndex > maxPages) {
		return [];
	}

	// Amount of items to skip to get current page
	// (pageIndex - 1), because Page 1 needs to skip 0 items
	// e.g. Page 2 => (2 - 1) * 5
	// => 5, skips the first five items
	const skipItemAmount = (pageIndex - 1) * MAX_ITEMS_PER_PAGE;

	// Also limit the amount of results to MAX_ITEMS
	return await reminderCollection.find(
		{ receiverIds: userId, isComplete: false },
		{ sort: { reminderDate: 'asc' } },
	).skip(skipItemAmount).limit(MAX_ITEMS_PER_PAGE).toArray();
}

/**
 * Gets all active reminders for a specified user
 * @param id id of the user
 * @return array of all found reminders for the specified user
 */
export async function getAllUserRemindersCursor(id: string) {
	return reminderCollection.find(
		{ receiverIds: id, isComplete: false },
		{ sort: { reminderDate: 'asc' } },
	);
}

/**
 * Returns only the reminderDate field of a document by id
 * @param id the id of the document
 * @returns the corresponding reminderDate
 */
export async function getReminderDate(id: string) {
	const collection = await reminderCollection.findOne(
		{ _id: id },
		{ projection: { reminderDate: 1, _id: 0 } },
	);
	return collection?.reminderDate;
}


export async function addTestReminder(reminder: DummyCreateReminder) {
	reminder.reminderContent = REMINDER_TEST_CONTENT;
	await reminderCollection.insertOne(reminder as any);
}

export async function addManyTestReminders(reminders: DummyCreateReminder[]) {
	reminders = reminders.map(r => {
		r.reminderContent = REMINDER_TEST_CONTENT;
		return r;
	});
	await reminderCollection.insertMany(reminders as any[]);
}


export async function deleteOldRemindersTEST() {
	reminderCollection.deleteMany({ isComplete: true, reminderContent: 'TEST_DELETE' });
}
