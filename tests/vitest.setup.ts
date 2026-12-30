import { afterAll, vitest } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';

// has to run before databaseAcces is imported
const mongoInstance = await MongoMemoryServer.create();
vitest.stubEnv('MONGO_URI', mongoInstance.getUri());

afterAll(async () => {
	await mongoInstance.stop();
	vitest.unstubAllEnvs();
});
