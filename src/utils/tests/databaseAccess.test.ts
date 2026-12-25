import { Collection, Db, MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
	addReceiverToReminder, cancelOwnedReminder, collectionNameMetrics, collectionNameReminders, createReminder, dbName, deleteOldReminders,
	findDueReminders, findReminderById, getUserRemindersPage, removeUserFromReminder, restoreReminder, setReminderDone, toggleReminderDelivery, updateReminder,
} from '../databaseAcces';
import { CreateReminder, Userbase } from '../DBTypes';

let dbClient: MongoClient;
const uri = globalThis.process.env['MONGO_URI'] as string;
let database: Db;
let reminderCollection: Collection<CreateReminder>;
let metricCollection: Collection<Userbase>;

beforeAll(async () => {
	// Create client
	dbClient = new MongoClient(uri);

	// Set up db and collections
	database = dbClient.db(dbName);
	reminderCollection = database.collection<CreateReminder>(collectionNameReminders);
	metricCollection = database.collection<Userbase>(collectionNameMetrics);
});

beforeEach(async () => {
	await reminderCollection.deleteMany({});
	await metricCollection.deleteMany({});
});

afterAll(async () => {
	await dbClient.close();
});

// Test data
const SIMPLE_REMINDER: CreateReminder = {
	_id: '123456789',
	channelId: '1073650563679518860',
	receiverIds: ['162948428316278785'],
	reminderContent: 'test reminder content',
	isComplete: false,
	sendInOriginalChannel: false,
	reminderDate: new Date(2000, 1, 1),
};


describe('basics', () => {
	test('database should be empty on init', async () => {
		const foundReminders = await reminderCollection.countDocuments();
		expect(foundReminders).toBe(0);

		const foundMetrics = await metricCollection.countDocuments();
		expect(foundMetrics).toBe(0);
	});
});

describe('simple db access', () => {
	describe('create reminders', () => {
		test('simple insert should add document and match', async () => {
			const insertedId = await createReminder(SIMPLE_REMINDER);

			// Check if ID matches
			expect(insertedId).toBe(SIMPLE_REMINDER._id);

			// Check if there is exactly onen document in the collection
			const foundReminders = await reminderCollection.countDocuments();
			expect(foundReminders).toBe(1);

			// Check if document matches when querying database
			const foundReminder = await reminderCollection.findOne({ _id: SIMPLE_REMINDER._id });
			expect(foundReminder).toMatchObject(SIMPLE_REMINDER);
		});

		test('multiple inserts should add documents and matchs', async () => {
			const insertedId1 = await createReminder(SIMPLE_REMINDER);

			const reminder2: CreateReminder = { ...SIMPLE_REMINDER, _id: '987654321' };
			const insertedId2 = await createReminder(reminder2);

			// Check if ID matches
			expect(insertedId1).toBe(SIMPLE_REMINDER._id);
			expect(insertedId2).toBe(reminder2._id);

			// Check if there are 2 documents in the collection
			const foundReminders = await reminderCollection.countDocuments();
			expect(foundReminders).toBe(2);

			// Check if document matches when querying database
			const foundReminder1 = await reminderCollection.findOne({ _id: SIMPLE_REMINDER._id });
			expect(foundReminder1).toMatchObject(SIMPLE_REMINDER);

			const foundReminder2 = await reminderCollection.findOne({ _id: reminder2._id });
			expect(foundReminder2).toMatchObject(reminder2);
		});

		test('insert with duplicate ids should fail', async () => {
			// Insert first document
			await createReminder(SIMPLE_REMINDER);

			// Insert duplicate document and expect error
			await expect(() => createReminder(SIMPLE_REMINDER)).rejects.toThrow('duplicate key error collection');
		});

		test('database should be empty after cleanup', async () => {
			const foundReminders = await reminderCollection.countDocuments();
			expect(foundReminders).toBe(0);

			const foundMetrics = await metricCollection.countDocuments();
			expect(foundMetrics).toBe(0);
		});
	});
});

describe('changing reminders', () => {
	const OWNER = SIMPLE_REMINDER.receiverIds[0];
	const OTHER = '2';
	const FUTURE_REMINDER: CreateReminder = { ...SIMPLE_REMINDER, reminderDate: new Date(Date.now() + 3_600_000) };
	const id = FUTURE_REMINDER._id;

	beforeEach(async () => {
		await createReminder({ ...FUTURE_REMINDER, receiverIds: [OWNER] });
	});

	test('only the owner can change a reminder', async () => {
		await addReceiverToReminder(id, OTHER);
		const changes = { reminderContent: 'new', reminderDate: new Date() };
		expect(await updateReminder(id, OTHER, changes)).toBeNull();
		expect(await cancelOwnedReminder(id, OTHER)).toBeNull();
		expect(await toggleReminderDelivery(id, OTHER)).toBeNull();
		expect(await updateReminder(id, OWNER, changes)).toMatchObject(changes);
	});

	test('toggling delivery flips the value both ways', async () => {
		expect((await toggleReminderDelivery(id, OWNER))?.sendInOriginalChannel).toBe(true);
		expect((await toggleReminderDelivery(id, OWNER))?.sendInOriginalChannel).toBe(false);
	});

	test('receivers can join once and leave, the owner has to stay', async () => {
		expect((await addReceiverToReminder(id, OTHER))?.receiverIds).toEqual([OWNER, OTHER]);
		expect(await addReceiverToReminder(id, OTHER)).toBeNull();
		expect(await removeUserFromReminder(id, OWNER)).toBeNull();
		expect((await removeUserFromReminder(id, OTHER))?.receiverIds).toEqual([OWNER]);
	});

	test('reminders are limited to 50 receivers', async () => {
		for (let i = 0; i < 49; i++) expect(await addReceiverToReminder(id, `user${ i }`)).not.toBeNull();
		expect(await addReceiverToReminder(id, 'one too many')).toBeNull();
	});

	test('canceled reminders can be restored', async () => {
		await cancelOwnedReminder(id, OWNER);
		expect(await toggleReminderDelivery(id, OWNER)).toBeNull();
		expect(await restoreReminder(id, OTHER)).toBeNull();
		const restored = await restoreReminder(id, OWNER);
		expect(restored?.isComplete).toBe(false);
		expect(restored).not.toHaveProperty('completedAt');
	});

	test('sent reminders can not be restored', async () => {
		await setReminderDone(FUTURE_REMINDER);
		expect(await restoreReminder(id, OWNER)).toBeNull();
	});

	test('due reminders do not include future or completed ones', async () => {
		expect(await findDueReminders()).toHaveLength(0);
		const later = new Date(Date.now() + 7_200_000);
		expect(await findDueReminders(later)).toHaveLength(1);
		await setReminderDone(FUTURE_REMINDER);
		expect(await findDueReminders(later)).toHaveLength(0);
	});

	test('cleanup keeps active and recently completed reminders', async () => {
		await createReminder({ ...FUTURE_REMINDER, _id: 'recent', isComplete: true, completedAt: new Date() });
		await createReminder({ ...FUTURE_REMINDER, _id: 'old', isComplete: true, completedAt: new Date(2020, 1, 1) });
		await createReminder({ ...FUTURE_REMINDER, _id: 'before v2', isComplete: true });
		await deleteOldReminders();
		expect(await findReminderById(id)).not.toBeNull();
		expect(await findReminderById('recent')).not.toBeNull();
		expect(await findReminderById('old')).toBeNull();
		expect(await findReminderById('before v2')).toBeNull();
	});

	test('pages are sorted and clamped', async () => {
		for (let i = 0; i < 6; i++) await createReminder({ ...FUTURE_REMINDER, _id: `r${ i }`, reminderDate: new Date(Date.now() + 1000 * (10 - i)) });
		const last = await getUserRemindersPage(99, OWNER);
		expect(last).toMatchObject({ page: 2, maxPages: 2, total: 7 });
		expect(last.reminders.map(r => r._id)).toEqual(['r0', id]);
		expect((await getUserRemindersPage(0, OWNER)).page).toBe(1);
		expect(await getUserRemindersPage(1, 'nobody')).toMatchObject({ reminders: [], page: 1, maxPages: 1, total: 0 });
	});
});
