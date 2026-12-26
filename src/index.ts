import { Cron } from 'croner';
import { Events } from 'discord.js';
import { client } from './client';
import { config } from './config';
import { deployCommands } from './handlers/command';
import { handleBotInteraction } from './handlers/interaction';
import { registerIntervals } from './intervalFunctions/registerIntervals';
import { sendNags } from './intervalFunctions/sendNags';
import { sendReminders } from './intervalFunctions/sendReminders';
import { sendSummaries } from './intervalFunctions/sendSummaries';
import { handleDM } from './messageEvents/directMessage';
import { startMetricsServer } from './monitoring/prometheus';
import { handleBotEvents, handleBotReady, handleInit } from './utils/botFunctions';
import { closeDatabase, connectDatabase } from './utils/databaseAcces';
import { secondsToMs, stringify } from './utils/functions';
import { logError, logInfo } from './utils/logHelpers';

// Docker stops containers after 10 seconds
const SHUTDOWN_TIMEOUT = secondsToMs(8);

const jobs: Cron[] = [];
const runningJobs = new Set<Promise<void>>();

/** Runs a function repeatedly and keeps track of it, so it's able to finish before shutting down */
function schedule(pattern: string, run: () => Promise<void>) {
	jobs.push(new Cron(pattern, async () => {
		const job = run();
		runningJobs.add(job);
		try {
			await job;
		} finally {
			runningJobs.delete(job);
		}
	}));
}

handleInit();
handleBotEvents(client);

// When the client is ready, run this code (only once)
client.once(Events.ClientReady, async readyClient => {
	handleBotReady(readyClient);
	registerIntervals();

	// Check for due reminders every 5 seconds. This also sends overdue reminders on startup
	schedule('*/5 * * * * *', () => sendReminders(readyClient));
	schedule('0 * * * * *', () => sendSummaries(readyClient));
	schedule('30 * * * * *', () => sendNags(readyClient));

	await deployCommands(readyClient);
});

// Register interaction handler
client.on(Events.InteractionCreate, handleBotInteraction);

// Register dm handler
client.on(Events.MessageCreate, async message => {
	// Don't trigger for bot messages
	if (message.author.bot || !message.channel.isDMBased()) return;
	try {
		await handleDM(message);
	} catch (err) {
		logError(`state="handleDM" error="${ stringify(err) }"`);
	}
});

async function shutdown() {
	logInfo('msg="shutting down"');
	for (const job of jobs) job.stop();
	// Closing the database before saving what was sent would send it again after the restart
	await Promise.race([
		Promise.allSettled(runningJobs),
		new Promise(resolve => setTimeout(resolve, SHUTDOWN_TIMEOUT)),
	]);
	await Promise.allSettled([client.destroy(), closeDatabase()]);
	process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

try {
	await connectDatabase();
} catch (err) {
	logError(`msg="could not connect to MongoDB, check MONGO_URI" error="${ stringify(err) }"`);
	process.exit(1);
}

if (config.metricsPort !== undefined) startMetricsServer(config.metricsPort);

// Log in to Discord with client token
try {
	await client.login(config.token);
} catch (err) {
	logError(`msg="could not log in, check TOKEN" error="${ stringify(err) }"`);
	process.exit(1);
}
