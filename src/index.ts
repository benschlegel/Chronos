// Require the necessary discord.js classes
import { Client, Collection, Events, GatewayIntentBits, IntentsBitField, InteractionType, Partials } from 'discord.js';
import { ButtonCustomID, ModalCustomID, SlashCommand } from './types';
import { stringify } from './functions';
import { refreshReminder } from './buttonEvents/refreshReminder';
import { addRemindee } from './buttonEvents/addRemindee';
import { cancelReminder } from './buttonEvents/cancelReminder';
import { toggleDelivery } from './buttonEvents/toggleDelivery';
import { deleteReminders } from './intervalFunctions/deleteReminders';
import { sendReminders } from './intervalFunctions/sendReminders';
import { editReminder } from './buttonEvents/editReminder';
import { previousPage } from './buttonEvents/listPage/previousPage';
import { nextPage } from './buttonEvents/listPage/nextPage';
import { refreshList } from './buttonEvents/listPage/refreshList';
import { activeReminderAmountGauge, uptimeGauge, userbaseGauge } from './monitoring/prometheus';
import { checkPing } from './intervalFunctions/checkPing';
import { getGlobalActiveDocuments, getUserbaseSize } from './utils/databaseAcces';
import { commandHandler } from './handlers/command';
import { Cron } from 'croner';
import { deleteReminderMessage } from './buttonEvents/sentReminder/deleteReminder';
import { handleDM } from './messageEvents/directMessage';
import chalk from 'chalk';
import { logBanner, logDebug, logError, logInfo, logTrace, logWarn } from './utils/logHelpers';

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
	logInfo(`msg="Ready! Logged in as ${chalk.bgYellow(c.user.tag)}"`);
	if (process.env.DEV) {
		logBanner(`
	   ______   __  __   ____     ____     _   __   ____     _____             ____     ______   _    __
	  / ____/  / / / /  / __ \\   / __ \\   / | / /  / __ \\   / ___/            / __ \\   / ____/  | |  / /
	 / /      / /_/ /  / /_/ /  / / / /  /  |/ /  / / / /   \\__ \\   ______   / / / /  / __/     | | / /
	/ /___   / __  /  / _, _/  / /_/ /  / /|  /  / /_/ /   ___/ /  /_____/  / /_/ /  / /___     | |/ /
	\\____/  /_/ /_/  /_/ |_|   \\____/  /_/ |_/   \\____/   /____/           /_____/  /_____/     |___/


		`);
	} else {
		logBanner(`
		 ______   __  __   ____     ____     _   __   ____     _____
		/ ____/  / / / /  / __ \\   / __ \\   / | / /  / __ \\   / ___/
	 / /      / /_/ /  / /_/ /  / / / /  /  |/ /  / / / /   \\__ \\
	/ /___   / __  /  / _, _/  / /_/ /  / /|  /  / /_/ /   ___/ /
	\\____/  /_/ /_/  /_/ |_|   \\____/  /_/ |_/   \\____/   /____/

		`);
	}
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
	// Handle button events
	// TODO: switch case or something
	if (interaction.isButton()) {
		if (interaction.customId === 'add-remindee' as ButtonCustomID) {
			await addRemindee(interaction);
		} else if (interaction.customId === 'edit-reminder' as ButtonCustomID) {
			await editReminder(interaction);
		} else if (interaction.customId === 'toggle-delivery' as ButtonCustomID) {
			await toggleDelivery(interaction);
		} else if (interaction.customId === 'cancel-reminder' as ButtonCustomID) {
			await cancelReminder(interaction);
		} else if (interaction.customId === 'refresh-reminder' as ButtonCustomID) {
			await refreshReminder(interaction);
		} else if (interaction.customId === 'previous-page' as ButtonCustomID) {
			await previousPage(interaction);
		} else if (interaction.customId === 'next-page' as ButtonCustomID) {
			await nextPage(interaction);
		} else if (interaction.customId === 'refresh-page' as ButtonCustomID) {
			await refreshList(interaction);
		} else if (interaction.customId === 'delete-reminder' as ButtonCustomID) {
			await deleteReminderMessage(interaction);
		}
	}

	// Gets executed after modal submit
	if (interaction.type === InteractionType.ModalSubmit) {
		if (interaction.customId === 'text-option-modal' as ModalCustomID) {
			//
		}
	}
	if (!interaction.isCommand()) return;

	const command = client.slashCommands.get(interaction.commandName);

	if (!command) return;

	try {
		await command.execute(interaction as any);
	} catch (error) {
		logError(`msg="There was an error while executing this command!" command="${ command.command?.name }" error="${ JSON.stringify(error).replaceAll('"', '\'') }"`);
		await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
	}
});

// Handle direct messages (without commands)
client.on('messageCreate', async message => {
	if (message.author.bot) return;
	logTrace(`msg="Direct message received." id="${ message.author.id }"`);
	await handleDM(message);
});

// TODO: move to separate function
// Log in to Discord with your client's token
client.login(process.env.TOKEN).catch(err => {
	logError(`msg="could not log in!" error="${ stringify(err) }"`);
});

client.on('debug', (message) => {
	logTrace(`type=clientDebug msg="${ stringify(message) }"`);
});

client.on('error', (message) => {
	logError(`type=clientError msg="${ stringify(message) }"`);
});

client.on('shardError', (message) => {
	logError(`type=shardError msg="${ stringify(message) }"`);
});

client.on('invalidated', () => {
	logError('type=invalidated');
});

client.on('shardDisconnect', (message) => {
	logError(`type=shardDisconnect msg="${ stringify(message) }"`);
});

client.rest.on('restDebug', (message: any) => {
	logTrace(`type=restDebug msg="${ stringify(message) }"`);
});

client.rest.on('rateLimited', (message: any) => {
	logWarn(`msg="rate limited!" data="${ stringify(message) }"`);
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

