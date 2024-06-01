import { afterAll, beforeAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';


// stubEnv needs to be here so env is stubbed in time for init code in databaseAccess.ts
const mongoInstance = await MongoMemoryServer.create();
vitest.stubEnv('MONGO_URI', mongoInstance.getUri());

beforeAll(() => {
	//
});

afterAll(async () => {
	await mongoInstance.stop();
	vitest.unstubAllEnvs();
});
