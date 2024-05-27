import { Client, Collection, Events, GatewayIntentBits, Partials } from 'discord.js';
import { SlashCommand } from './types';
import { stringify } from './utils/functions';
import { sendReminders } from './intervalFunctions/sendReminders';
import { commandHandler } from './handlers/command';
import { Cron } from 'croner';
import { handleDM } from './messageEvents/directMessage';
import { logError, logTrace } from './utils/logHelpers';
import { handleBotInteraction, handleBotReady, handleInit } from './utils/botFunctions';
import { registerIntervals } from './intervalFunctions/registerIntervals';

// Handle startup logs, prometheus, etc
handleInit();

// Create a new client instance
export const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages, GatewayIntentBits.DirectMessageReactions], partials: [Partials.Channel], presence: { activities: [{ name: '/remindme' }] } });

// When the client is ready, run this code (only once)
// We use 'c' for the event parameter to keep it separate from the already defined 'client'
client.once(Events.ClientReady, c => {
	handleBotReady(c);
	registerIntervals();

	// Try to send overdue reminders on startup
	sendReminders().then(() => {
		logTrace('msg="Checking for reminders (startup)"');
	});

	// register cron job for sendReminders, triggers "every first second", once per minute
	Cron('1 * * * * *', { timezone: 'Europe/Vienna' }, sendReminders);
});

// load commands
client.slashCommands = new Collection<string, SlashCommand>();

// load command handler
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

// Log in to Discord with client token
client.login(globalThis.process.env.TOKEN).catch(err => {
	logError(`msg="could not log in!" error="${ stringify(err) }"`);
});
