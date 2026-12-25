import { afterAll, vitest } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';

// stubEnv needs to be here so env is stubbed in time for init code in databaseAcces.ts.
// It also makes sure the tests (which clear the database) never use the MONGO_URI of a .env file
const mongoInstance = await MongoMemoryServer.create();
vitest.stubEnv('MONGO_URI', mongoInstance.getUri());

afterAll(async () => {
	await mongoInstance.stop();
	vitest.unstubAllEnvs();
});
