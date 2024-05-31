import { afterAll, beforeAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongoInstance: MongoMemoryServer;

beforeAll(async () => {
	mongoInstance = await MongoMemoryServer.create({ instance: { port: 22329, ip: '127.0.0.1' } });
});

afterAll(async () => {
	await mongoInstance.stop();
	vi.unstubAllGlobals();
});
