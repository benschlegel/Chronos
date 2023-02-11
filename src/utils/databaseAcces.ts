import { MongoClient, ObjectId } from 'mongodb';
import { Choice, CreateChoice, CreateReminder } from './DBTypes';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const process = require('process');

const uri = process.env['MONGO_URI'];
const dbName = 'Chronos';
const collectionName = 'reminders';
// Use connect method to connect to the server
const dbClient = new MongoClient(uri);

export async function createReminder(reminder: CreateReminder): Promise<string> {
	const database = dbClient.db(dbName);
	// Specifying a Schema is optional, but it enables type hints on
	// finds and inserts
	const reminderCollection = database.collection<CreateReminder>(collectionName);
	const result = await reminderCollection.insertOne(reminder);
	return result.insertedId;
}

export async function deleteOldReminders() {
	const database = dbClient.db(dbName);
	// Specifying a Schema is optional, but it enables type hints on
	// finds and inserts
	const reminderCollection = database.collection<CreateReminder>(collectionName);
	reminderCollection.deleteMany({ isComplete: true });
}

export async function findDueReminders() {
	// Get current timestamp
	const now = new Date();

	const database = dbClient.db(dbName);
	const reminderCollection = database.collection<CreateReminder>(collectionName);
	return await reminderCollection.find({ reminderDate: { $lte: now }, isComplete: false }).toArray();
}

export async function setRemindersDone(ids: string[]) {
	const database = dbClient.db(dbName);
	const reminderCollection = database.collection<CreateReminder>(collectionName);
	await reminderCollection.updateMany(
		{ _id: { $in: ids } },
		{ $set: { isComplete: true } },
	);
}

export async function isUserReminderOwner(reminderId: string, userid: string) {
	const database = dbClient.db(dbName);
	const reminderCollection = database.collection<CreateReminder>(collectionName);
	const doc = await reminderCollection.findOne(
		{ _id: reminderId },
	);

	// user is the owner, if he is the first entry in receivers array
	return doc?.receiverIds[0] === userid;
}

export async function addReceiverToReminder(_id: string, receiverId: string) {
	const database = dbClient.db(dbName);
	const reminderCollection = database.collection<CreateReminder>(collectionName);
	// Find reminder by id and add receiver
	// Also switch sendInOriginalChannel to true as a default value, if there are multiple receivers
	await reminderCollection.findOneAndUpdate(
		{ _id: _id },
		{
			$addToSet: { receiverIds: receiverId },
			$set: { sendInOriginalChannel: true },
		});
}


export async function addChoice(choice: Choice) {
	const database = dbClient.db(dbName);
	const choiceCollection = database.collection<CreateChoice>(collectionName);
	await choiceCollection.updateOne(
		{ _id: choice.updateId },
		{ $push: { choices: choice.name } },
	);
}

export async function setChoice(id: string, choice: CreateChoice) {
	const database = dbClient.db(dbName);
	const choiceCollection = database.collection<CreateChoice>(collectionName);
	await choiceCollection.findOneAndReplace(
		{ _id: choice._id },
		choice,
	);
}

// Expects all choices to have the same
export async function clearChoices(id: string) {
	const database = dbClient.db(dbName);
	const choiceCollection = database.collection<CreateChoice>(collectionName);
	await choiceCollection.updateMany(
		{ _id: id },
		{ $set: { choices: [] } },
	);
}

export async function getChoices(id: string): Promise<string[] | undefined> {
	const database = dbClient.db(dbName);
	const choiceCollection = database.collection<CreateChoice>(collectionName);
	const choice = await choiceCollection.findOne({ _id: id });
	return choice?.choices;
}

export async function getFullChoice(id: string) {
	const database = dbClient.db(dbName);
	const choiceCollection = database.collection<CreateChoice>(collectionName);
	const choice = await choiceCollection.findOne({ _id: id });
	return choice;
}

// export async function editField(id: string, field: keyof CreateChoice, value: any) {
// 	console.log('field: ' + field + ', vaslue: ' + value);
// }
