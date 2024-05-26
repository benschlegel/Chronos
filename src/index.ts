// Require the necessary discord.js classes
import { Client, Collection, Events, GatewayIntentBits, IntentsBitField, Partials } from 'discord.js';
import { SlashCommand } from './types';
import { stringify } from './functions';
import { deleteReminders } from './intervalFunctions/deleteReminders';
import { sendReminders } from './intervalFunctions/sendReminders';
import { activeReminderAmountGauge, uptimeGauge, userbaseGauge } from './monitoring/prometheus';
import { checkPing } from './intervalFunctions/checkPing';
import { getGlobalActiveDocuments, getUserbaseSize } from './utils/databaseAcces';
import { commandHandler } from './handlers/command';
import { Cron } from 'croner';
import { handleDM } from './messageEvents/directMessage';
import { logDebug, logError, logInfo, logTrace } from './utils/logHelpers';
import { handleBotInteraction, handleBotReady } from './utils/botFunctions';

const currSeconds = new Date().getSeconds();

// Deletes all polls that are finished once per hour
// Start setInterval on full minutes (so reminders are accurate)
// 60 - currSeconds to get seconds until full minute
// multiply by 1000 to get ms and add 80ms to make filtering db easier
// TODO: add helpers (minutes(10), seconds(30), etc)
const timeout = ((60 - currSeconds) * 1000) + 80;
const reminderInterval = 60 * 1000;
const deleteInterval = 60 * 10 * 1000;
const pingInterval = 5 * 1000;
const checkAliveInterval = 30 * 1000;

// Uncomment this for testing purposes
// const interval = 20 * 1000;
// const timeout = 1000;
logTrace(`msg="Node.js version: ${ process.version }"`);
logTrace(`msg"Package versions: ${ stringify(process.versions) }"`);
logDebug(`msg="server startup waiting" data="${ timeout }"`);

// Set prometheus defaults
// Get docs and set them via prometheus
// TODO: handle in init function
getGlobalActiveDocuments().then((count) => {
	activeReminderAmountGauge.set(count);
});

getUserbaseSize().then((res) => {
	const arr = res.toArray();
	arr.then((doc) => {
		const size = doc.length > 0 ? doc[0]['size'] : 0;
		userbaseGauge.set(size);
	});
});

// sendReminders, triggers "every first second", once per minute
Cron('1 * * * * *', { timezone: 'Europe/Vienna' }, sendReminders);

// Other intervals
setInterval(deleteReminders, deleteInterval);
setInterval(checkUptime, checkAliveInterval);
setInterval(checkPing, pingInterval);

// Create a new client instance
// TODO: remove duplicate intents (IntentBitField.Flags = GatewayIntentBits)
export const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages, GatewayIntentBits.DirectMessageReactions, IntentsBitField.Flags.DirectMessages, IntentsBitField.Flags.DirectMessageReactions], partials: [Partials.Channel], presence: { activities: [{ name: '/remindme' }] } });

// When the client is ready, run this code (only once)
// We use 'c' for the event parameter to keep it separate from the already defined 'client'
client.once(Events.ClientReady, c => {
	handleBotReady(c);
	logInfo(`type=config msg="sendreminder interval" data="${ reminderInterval }ms"`);
	logInfo(`type=config msg="delete interval" data="${ deleteInterval }ms"`);
	logInfo(`type=config msg="check alive and restart interval" data="${ checkAliveInterval }ms"`);
	logInfo(`type=config msg="ping interval" data="${ pingInterval }ms"`);
});

// load commands
client.slashCommands = new Collection<string, SlashCommand>();

// load handler
commandHandler(client);

client.on('interactionCreate', async interaction => {
	await handleBotInteraction(interaction, client);
});

// Handle direct messages (without commands)
client.on('messageCreate', async message => {
	if (message.author.bot) return;
	await handleDM(message);
});

// Log in to Discord with your client's token
client.login(process.env.TOKEN).catch(err => {
	logError(`msg="could not log in!" error="${ stringify(err) }"`);
});

function checkUptime() {
	console.log('level=trace msg="last alive at" data="' + client.readyAt?.toLocaleString() + '"');
	// Set uptime
	if (client.uptime) {
		uptimeGauge.set(client.uptime);
	} else {
		// If no uptime found, set to 0
		uptimeGauge.set(0);
	}
}

