import { afterAll, beforeAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';


// stubEnv needs to be here so env is stubbed in time for init code in databaseAccess.ts
const mongoInstance = await MongoMemoryServer.create();
vitest.stubEnv('MONGO_URI', mongoInstance.getUri());

// Mock bun module
vi.mock('bun', () => ({
	default: {
		serve: vi.fn(() => ({
			fetch: vi.fn(() => Promise.resolve()),
			error: vi.fn(),
		})),
	},
}));
beforeAll(() => {
	//
});

afterAll(async () => {
	await mongoInstance.stop();
	vitest.unstubAllEnvs();
});
