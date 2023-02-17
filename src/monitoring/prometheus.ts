import { server } from '../monitoring/startFastify';
import * as client from 'prom-client';

const collectDefaultMetrics = client.collectDefaultMetrics;
const prefix = 'chronos_';
collectDefaultMetrics({ prefix });

export const gateway = getGateway();

export const promNumRequests = new client.Counter({
	name: prefix + 'num_requests',
	help: 'Number of commands executed on this bot',
	labelNames: ['remindme', 'listReminders', 'showReminders'] as const,
});

export const heartbeatGauge = new client.Gauge({
	name: prefix + 'heartbeat',
	help: 'Discord heartbeat (from logs)',
});

export const manualHeartbeatGauge = new client.Gauge({
	name: prefix + 'manual_heartbeat',
	help: 'Discord heartbeat (manual)',
});

export const reminderTimeGauge = new client.Gauge({
	name: prefix + 'reminder_time',
	help: 'Time it took to find/send all reminders',
	labelNames: ['find', 'send'] as const,
});

export const sentReminderAmountGauge = new client.Gauge({
	name: prefix + 'sent_reminder_count',
	help: 'Amount of reminders being sent out',
});

export const activeReminderAmountGauge = new client.Gauge({
	name: prefix + 'reminder_count',
	help: 'Amount of total reminders',
});


// Declare monitoring route
server.get('/metrics', async () => {
	return await client.register.metrics();
});

function getGateway() {
	const env_gateway = process.env['PROM_PUSH_GATEWAY'];
	if (env_gateway) {
		return new client.Pushgateway(env_gateway);
	} else {
		return null;
	}
}
