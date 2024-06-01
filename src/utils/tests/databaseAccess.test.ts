import { Collection, Db, MongoClient } from 'mongodb';
import { describe, test, expect } from 'vitest';
import { collectionNameMetrics, collectionNameReminders, createReminder, dbName } from '../databaseAcces';
import { CreateReminder, Userbase } from '../DBTypes';

let dbClient: MongoClient;
const uri = globalThis.process.env.MONGO_URI;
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
	describe.sequential('create reminders', () => {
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
			expect(0).toBe(0);
		});

		test('database should be empty after cleanup', async () => {
			const foundReminders = await reminderCollection.countDocuments();
			expect(foundReminders).toBe(0);

			const foundMetrics = await metricCollection.countDocuments();
			expect(foundMetrics).toBe(0);
		});
	});
});
