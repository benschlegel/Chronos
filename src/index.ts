// Require the necessary discord.js classes
import { ActionRowBuilder, APIEmbed, APIEmbedField, ButtonInteraction, CacheType, Client, Collection, EmbedBuilder, Events, GatewayIntentBits, IntentsBitField, InteractionType, JSONEncodable, ModalActionRowComponentBuilder, ModalBuilder, Partials, TextChannel, TextInputBuilder, TextInputStyle } from 'discord.js';
import { ButtonCustomID, ModalCustomID, SlashCommand } from './types';
import { readdirSync } from 'fs';
import { join } from 'path';
import { CreateReminder } from './utils/DBTypes';
import { addReceiverToReminder, deleteOldReminders, findAndToggleDelivery, findDueReminders, findReminderById, getReminderDate, isUserReminderOwner, isUserReminderParticipant, removeUserFromReminder, setRemindersDone } from './utils/databaseAcces';
import { formatDate, formattedDateTimeDifference, getReminderHeaderText, stringify } from './functions';
import { OriginalReminderEmbed } from './components/embeds';
import { refreshReminder } from './buttonEvents/refreshReminder';
import { addRemindee } from './buttonEvents/addRemindee';
import { cancelReminder } from './buttonEvents/cancelReminder';
import { toggleDelivery } from './buttonEvents/toggleDelivery';
import { deleteReminders } from './intervalFunctions/deleteReminders';
import { sendReminders } from './intervalFunctions/sendReminders';
import { editReminder } from './buttonEvents/editReminder';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const process = require('process');

// Deletes all polls that are finished once per hour
// Start setInterval on full minutes (so reminders are accurate)
const currSeconds = new Date().getSeconds();

// 60 - currSeconds to get seconds until full minute
// multiply by 1000 to get ms and add 80ms to make filtering db easier
const timeout = ((60 - currSeconds) * 1000) + 80;
const reminderInterval = 60 * 1000;
const deleteInterval = 60 * 10 * 1000;
let checkAliveInterval = 30 * 1000;

// Uncomment this for testing purposes
// const interval = 20 * 1000;
// const timeout = 1000;
console.log('level=debug msg="server startup waiting" data="' + timeout + '"');

// sendReminders
setTimeout(() => {
	// Trigger all reminders that are due
	console.log('level=debug msg="triggering timeout, starting interval"');

	// Send once because setInterval waits 1 full interval before starting
	// Fixes problem where server waits for full minute, then another minute (interval)
	sendReminders();
	setInterval(sendReminders, reminderInterval);
}, timeout);

// Other intervals
setInterval(deleteReminders, deleteInterval);
setInterval(checkAliveAndRestart, checkAliveInterval);

// Create a new client instance
export const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages, GatewayIntentBits.DirectMessageReactions, IntentsBitField.Flags.DirectMessages, IntentsBitField.Flags.DirectMessageReactions], partials: [Partials.Channel] });

// When the client is ready, run this code (only once)
// We use 'c' for the event parameter to keep it separate from the already defined 'client'
client.once(Events.ClientReady, c => {
	console.log(`level=info msg="Ready! Logged in as ${c.user.tag}"`);
	console.log('level=info type=config msg="sendreminder interval" data="' + reminderInterval + 'ms"');
	console.log('level=info type=config msg="delete interval" data="' + deleteInterval + 'ms"');
	console.log('level=info type=config msg="check alive and restart interval" data="' + checkAliveInterval + 'ms"');

	client.user?.setActivity('/remindme');
});

// TODO: rename reminder attributes
// TODO: on full day,

// load commands
client.slashCommands = new Collection<string, SlashCommand>();

// load handlers
const handlersDir = join(__dirname, './handlers');
readdirSync(handlersDir).forEach(handler => {
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	require(`${handlersDir}/${handler}`)(client);
});

client.on('debug', (message) => {
	console.log('level=trace type=clientDebug msg="' + stringify(message) + '"');
});

client.on('interactionCreate', async interaction => {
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
		console.log('level=error msg="There was an error while executing this command!" command="' + command.command?.name + '" error="' + JSON.stringify(error).replaceAll('"', '\'') + '"');
		await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
	}
});

// Log in to Discord with your client's token
const start = performance.now();
client.login(process.env['TOKEN']);
const end = performance.now();
console.log('level=info msg="login in took" data=' + (end - start) + 'ms');


// Maybe move this to /intervalFunctions, see if exporting client works (+ find way to change checkAliveInterval)
function checkAliveAndRestart() {
	console.log('level=debug msg="checking alive..."');
	// fetching a random guild to see if the bot is still connected, if this results in an error => bot is dead 🕯️
	client.fetchGuildPreview('1058787785030500492').catch((error) => {
		// Set interval to keep checking every 5 seconds
		checkAliveInterval = 5000;

		// Logging
		console.log('level=error msg="bot disconnected!" error="' + stringify(error) + '"');
		console.log('level=info msg="attempting to reconnect..."');

		// Attempt new login, log depending on success
		client.login(process.env['TOKEN']).catch((err) => {
			console.log('level=error msg="failed to reconnect!" error="' + stringify(err) + '"');
		}).then(() => {
			console.log('level=info msg="successfully reconnected!"');
		});
	}).then(() => {
		// Logging
		console.log('level=debug msg="still alive!"');
		// If bot is alive, reset check time back to 30 seconds
		checkAliveInterval = 30 * 1000;
	});
}
