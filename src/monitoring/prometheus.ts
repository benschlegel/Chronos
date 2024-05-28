import { logError } from '../utils/logHelpers';
import { stringify } from '../utils/functions';
import * as client from 'prom-client';
import Bun from 'bun';
const collectDefaultMetrics = client.collectDefaultMetrics;
const prefix = 'chronos_';
collectDefaultMetrics({ prefix });

export const promNumRequests = new client.Counter({
	name: prefix + 'num_requests',
	help: 'Number of commands executed on this bot',
	labelNames: ['remindme', 'listReminders', 'showReminders'] as const,
});

export const heartbeatGauge = new client.Gauge({
	name: prefix + 'heartbeat',
	help: 'Discord heartbeat (manual)',
});

export const reminderTimeGauge = new client.Gauge({
	name: prefix + 'reminder_time',
	help: 'Time it took to find/send all reminders',
	labelNames: ['find', 'send', 'delete'] as const,
});

reminderTimeGauge.set({ find: 'find' }, 0);
reminderTimeGauge.set({ send: 'send' }, 0);

export const sentReminderAmountGauge = new client.Gauge({
	name: prefix + 'sent_reminder_count',
	help: 'Amount of reminders being sent out',
});

export const activeReminderAmountGauge = new client.Gauge({
	name: prefix + 'reminder_count',
	help: 'Amount of total reminders',
});

export const uptimeGauge = new client.Gauge({
	name: prefix + 'uptime',
	help: 'Uptime of the bot.',
});

export const userbaseGauge = new client.Gauge({
	name: prefix + 'userbase',
	help: 'Number of users using this bot.',
});

export const userbaseTimeGauge = new client.Gauge({
	name: prefix + 'userbase_time',
	help: 'The time it took to update the userbase.',
});

// Declare monitoring route
Bun.serve({
	port: 80,
	async fetch(req) {
		const url = new URL(req.url);
		if (url.pathname === '/metrics') {
			return new Response(await client.register.metrics());
		}
		return new Response('404!');
	},
	error(error) {
		logError(`msg="bun serve error" error="${ stringify(error) }"`);
		process.exit(1);
	},
});
