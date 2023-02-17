import { server } from '../monitoring/startFastify';
import * as client from 'prom-client';

const collectDefaultMetrics = client.collectDefaultMetrics;
const prefix = 'chronos_';
collectDefaultMetrics({ prefix });

export const promNumRequests = new client.Counter({
	name: 'num_requests',
	help: 'Number of commands executed on this bot',
	labelNames: ['remindme', 'listReminders', 'showReminders'] as const,
});

// Declare monitoring route
server.get('/metrics', async () => {
	return await client.register.metrics();
});
