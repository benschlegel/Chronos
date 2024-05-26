// Require the necessary discord.js classes
import { Client, Collection, Events, GatewayIntentBits, Partials } from 'discord.js';
import { SlashCommand } from './types';
import { stringify } from './functions';
import { deleteReminders } from './intervalFunctions/deleteReminders';
import { sendReminders } from './intervalFunctions/sendReminders';
import { uptimeGauge } from './monitoring/prometheus';
import { checkPing } from './intervalFunctions/checkPing';
import { commandHandler } from './handlers/command';
import { Cron } from 'croner';
import { handleDM } from './messageEvents/directMessage';
import { logError, logInfo } from './utils/logHelpers';
import { handleBotInteraction, handleBotReady, handleInit } from './utils/botFunctions';


// Deletes all polls that are finished once per hour
// multiply by 1000 to get ms and add 80ms to make filtering db easier
// TODO: add helpers (minutes(10), seconds(30), etc)
const deleteInterval = 60 * 10 * 1000;
const pingInterval = 5 * 1000;
const checkAliveInterval = 30 * 1000;


// cron job for sendReminders, triggers "every first second", once per minute
Cron('1 * * * * *', { timezone: 'Europe/Vienna' }, sendReminders);

// Handle startup logs, prometheus, etc
handleInit();

// Other intervals
setInterval(deleteReminders, deleteInterval);
setInterval(checkUptime, checkAliveInterval);
setInterval(checkPing, pingInterval);

// Create a new client instance
export const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages, GatewayIntentBits.DirectMessageReactions], partials: [Partials.Channel], presence: { activities: [{ name: '/remindme' }] } });

// When the client is ready, run this code (only once)
// We use 'c' for the event parameter to keep it separate from the already defined 'client'
client.once(Events.ClientReady, c => {
	handleBotReady(c);
	// TODO: move to interval function
	logInfo(`type="config" msg="delete interval" data="${ deleteInterval }ms"`);
	logInfo(`type="config" msg="check alive and restart interval" data="${ checkAliveInterval }ms"`);
	logInfo(`type="config" msg="ping interval" data="${ pingInterval }ms"`);
});

// load commands
client.slashCommands = new Collection<string, SlashCommand>();

// load handler
commandHandler(client);

// Register interaction handler
client.on('interactionCreate', async interaction => {
	await handleBotInteraction(interaction, client);
});

// Register dm handler
client.on('messageCreate', async message => {
	// Don't trigger for bot messages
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

