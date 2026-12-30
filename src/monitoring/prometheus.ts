import { logError, logInfo } from '../utils/logHelpers';
import { stringify } from '../utils/functions';
import { addToUserbase, getGlobalActiveDocuments, getUserbaseSize } from '../utils/databaseAcces';
import * as client from 'prom-client';
const collectDefaultMetrics = client.collectDefaultMetrics;
const prefix = 'chronos_';
collectDefaultMetrics({ prefix });

export const promNumRequests = new client.Counter({
	name: prefix + 'num_requests',
	help: 'Number of commands executed on this bot',
	labelNames: ['remindme', 'listReminders', 'showReminders'] as const,
});

export const promNumCommands = new client.Counter({
	name: prefix + 'commands_total',
	help: 'How often each command was used, without knowing by whom',
	labelNames: ['command', 'source'] as const,
});

export const activeUsersGauge = new client.Gauge({
	name: prefix + 'active_users',
	help: 'Number of users since midnight (UTC) or the last restart',
	collect() {
		startNewDay();
		this.set(activeUsers.size);
	},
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
	async collect() {
		this.set(await getGlobalActiveDocuments());
	},
});

export const uptimeGauge = new client.Gauge({
	name: prefix + 'uptime',
	help: 'Uptime of the bot.',
});

export const userbaseGauge = new client.Gauge({
	name: prefix + 'userbase',
	help: 'Number of users using this bot.',
	async collect() {
		this.set(await getUserbaseSize());
	},
});

export const userbaseTimeGauge = new client.Gauge({
	name: prefix + 'userbase_time',
	help: 'The time it took to update the userbase.',
});

const knownUsers = new Set<string>();

export function updateUserbase(id: string) {
	if (knownUsers.has(id)) return;
	const endUserbaseTimer = userbaseTimeGauge.startTimer();
	addToUserbase(id)
		.then(() => {
			knownUsers.add(id);
			endUserbaseTimer();
		})
		.catch(err => logError(`msg="couldn't update userbase" error="${ stringify(err) }"`));
}

export function forgetUser(id: string) {
	knownUsers.delete(id);
	activeUsers.delete(id);
}

// only in memory, so it's never saved or logged who was active
const activeUsers = new Set<string>();
let currentDay = '';

function startNewDay() {
	const day = new Date().toISOString().slice(0, 10);
	if (day === currentDay) return;
	currentDay = day;
	activeUsers.clear();
}

export function trackActiveUser(id: string) {
	startNewDay();
	activeUsers.add(id);
}

// what is used, but not by whom
export function trackCommand(command: string, source: 'command' | 'dm' = 'command') {
	promNumCommands.inc({ command, source });
	logInfo(`command="${ command }" source="${ source }"`);
}

export function startMetricsServer(port: number) {
	try {
		const server = Bun.serve({
			port,
			async fetch(req) {
				if (new URL(req.url).pathname !== '/metrics') {
					return new Response('404!', { status: 404 });
				}
				return new Response(await client.register.metrics(), { headers: { 'Content-Type': client.register.contentType } });
			},
			error(error) {
				logError(`msg="bun serve error" error="${ stringify(error) }"`);
				return new Response('Internal server error', { status: 500 });
			},
		});
		logInfo(`type="config" msg="metrics available" data="http://localhost:${ server.port }/metrics"`);
	} catch (err) {
		logError(`msg="couldn't start metrics server, continuing without it" port="${ port }" error="${ stringify(err) }"`);
	}
}
