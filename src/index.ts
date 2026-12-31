import { Cron } from 'croner';
import { Client, Events } from 'discord.js';
import { client } from './client';
import { config } from './config';
import { welcomeGuild } from './guildEvents/welcomeGuild';
import { deployCommands } from './handlers/command';
import { handleBotInteraction } from './handlers/interaction';
import { registerIntervals } from './intervalFunctions/registerIntervals';
import { sendEarlyReminders } from './intervalFunctions/sendEarly';
import { sendNags } from './intervalFunctions/sendNags';
import { sendReminders } from './intervalFunctions/sendReminders';
import { sendSummaries } from './intervalFunctions/sendSummaries';
import { handleDM } from './messageEvents/directMessage';
import { startMetricsServer } from './monitoring/prometheus';
import { handleBotEvents, handleBotReady, handleInit } from './utils/botFunctions';
import { closeDatabase, connectDatabase, deleteGuildSettings, deleteOtherGuildSettings } from './utils/databaseAcces';
import { secondsToMs, stringify } from './utils/functions';
import { logError, logInfo } from './utils/logHelpers';

// docker kills after 10 seconds
const SHUTDOWN_TIMEOUT = secondsToMs(8);

const jobs: Cron[] = [];
const runningJobs = new Set<Promise<void>>();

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

client.once(Events.ClientReady, async readyClient => {
	handleBotReady(readyClient);
	registerIntervals();

	schedule('*/5 * * * * *', () => sendReminders(readyClient));
	schedule('0 * * * * *', () => sendSummaries(readyClient));
	schedule('0 * * * * *', () => sendEarlyReminders(readyClient));
	schedule('30 * * * * *', () => sendNags(readyClient));

	await deployCommands(readyClient);
	await deleteLeftGuilds(readyClient);
});

// removed while the bot was offline
async function deleteLeftGuilds({ guilds }: Client<true>) {
	// includes servers with an outage
	const guildIds = [...guilds.cache.keys()];
	if (guildIds.length === 0) return;
	try {
		const { deletedCount } = await deleteOtherGuildSettings(guildIds);
		if (deletedCount > 0) logInfo(`msg="deleted settings of servers without the bot" data="${ deletedCount }"`);
	} catch (err) {
		logError(`state="deleteLeftGuilds" error="${ stringify(err) }"`);
	}
}

client.on(Events.InteractionCreate, handleBotInteraction);

client.on(Events.GuildCreate, async guild => {
	try {
		await welcomeGuild(guild);
	} catch (err) {
		logError(`state="welcomeGuild" error="${ stringify(err) }"`);
	}
});

// not emitted for outages, those are GuildUnavailable
client.on(Events.GuildDelete, async guild => {
	try {
		await deleteGuildSettings(guild.id);
	} catch (err) {
		logError(`state="deleteGuildSettings" error="${ stringify(err) }"`);
	}
});

client.on(Events.MessageCreate, async message => {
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

try {
	await client.login(config.token);
} catch (err) {
	logError(`msg="could not log in, check TOKEN" error="${ stringify(err) }"`);
	process.exit(1);
}
