import { Collection, Db, MongoClient } from 'mongodb';
import { describe, test, expect } from 'vitest';
import { collectionNameMetrics, collectionNameReminders, dbName } from '../databaseAcces';
import { CreateReminder, Userbase } from '../DBTypes';

const uri = globalThis.process.env.MONGO_URI;
let database: Db;
let reminderCollection: Collection<CreateReminder>;
let metricCollection: Collection<Userbase>;

beforeAll(async () => {
	// Create client
	const dbClient = new MongoClient(uri);

	// Set up db and collections
	database = dbClient.db(dbName);
	reminderCollection = database.collection<CreateReminder>(collectionNameReminders);
	metricCollection = database.collection<Userbase>(collectionNameMetrics);
});

beforeEach(() => {
	reminderCollection.deleteMany({});
	metricCollection.deleteMany({});
});

describe('basics', () => {
	test('database should be empty on init', () => {
		expect('test').toBe('test');
	});
});
