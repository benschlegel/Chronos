// Require the necessary discord.js classes
import { ActionRowBuilder, APIEmbed, APIEmbedField, ButtonInteraction, CacheType, Client, Collection, EmbedBuilder, Events, GatewayIntentBits, IntentsBitField, InteractionType, JSONEncodable, ModalActionRowComponentBuilder, ModalBuilder, Partials, TextChannel, TextInputBuilder, TextInputStyle } from 'discord.js';
import { ButtonCustomID, ModalCustomID, SlashCommand } from './types';
import { readdirSync } from 'fs';
import { join } from 'path';
import { CreateReminder } from './utils/DBTypes';
import { addReceiverToReminder, deleteOldReminders, findAndToggleDelivery, findDueReminders, findReminderById, getReminderDate, isUserReminderOwner, isUserReminderParticipant, removeUserFromReminder, setRemindersDone } from './utils/databaseAcces';
import { formatDate, formattedDateTimeDifference, getReminderHeaderText, stringify } from './functions';
import { OriginalReminderEmbed } from './components/embeds';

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

setTimeout(() => {
	// Trigger all reminders that are due
	console.log('level=debug msg="triggering timeout, starting interval"');

	// Send once because setInterval waits 1 full interval before starting
	// Fixes problem where server waits for full minute, then another minute (interval)
	sendReminders();
	setInterval(sendReminders, reminderInterval);
}, timeout);

setInterval(deleteReminders, deleteInterval);
setInterval(checkAliveAndRestart, checkAliveInterval);

// Create a new client instance
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages, GatewayIntentBits.DirectMessageReactions, IntentsBitField.Flags.DirectMessages, IntentsBitField.Flags.DirectMessageReactions], partials: [Partials.Channel] });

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

function deleteReminders() {
	console.log('level=debug msg="deleting old reminders..."');
	deleteOldReminders();
}

function sendReminders() {
	console.log('level=info msg="sending reminders now"');

	// Start timer
	const start = performance.now();
	findDueReminders().then((reminders) => {
		console.log('level=debug msg="all due reminders" data="' + stringify(reminders) + '"');
		for (const reminder of reminders) {
			sendReminder(reminder);
		}

		// Stop timer
		const end = performance.now();
		console.log('level=info msg="sending reminders took" data=' + (end - start) + 'ms');
	});
}

function sendReminder(reminder: CreateReminder) {
	// Create embed
	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⌛ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(reminder.reminderDate) },
		).setTimestamp(new Date());

	// Check if bot should send dm or in original channel
	if (reminder.sendInOriginalChannel) {
		// Convert all ids to discord "@" tags to be used in the message later
		const discordTags: string[] = [];
		for (const receiverId of reminder.receiverIds) {
			discordTags.push('<@' + receiverId + '>');
		}

		const channel = client.channels.cache.get(reminder.channelId) as TextChannel;

		if (reminder.mention) {
			const role = channel.guild.roles.cache.get(reminder.mention);
			if (role) {
				discordTags.push('<@&' + role + '>');
			} else {
				discordTags.push('<@' + reminder.mention + '>');
			}
		}

		const text = discordTags.join('\n');


		// Send response
		channel.send(
			{ content: text,
				embeds: [
					reminderEmbed,
				],
			}).then(msg => {
			console.log('level=trace command="sendReminder" reminderTitle="' + reminder.reminderContent + '" delivery=channel mentions="' + msg.mentions.parsedUsers + '"');
			setRemindersDone([reminder._id]);
		}).catch((e) => {
			console.log('level=error state=sendReminder param="' + stringify(reminder) + '" msg="couldn\'t send message (in channel)" id="' + channel + '" error="' + stringify(e) + '"');
		});
	} else {
		for (const receiverId of reminder.receiverIds) {
			const text = 'Reminder: ';
			// Send response
			client.users.send(receiverId,
				{ content: text,
					embeds: [
						reminderEmbed,
					],
				}).then(msg => {
				console.log('level=trace command="sendReminder" reminderTitle="' + reminder.reminderContent + '" id="' + receiverId + '" delivery=DM mentions="' + msg.mentions.parsedUsers + '"');
				setRemindersDone([reminder._id]);
				// maybe add buttons to delete reminder
			}).catch((e) => {
				console.log('level=error state=sendReminder param="' + stringify(reminder) + '" msg="couldn\'t send message (in DM)" id="' + receiverId + '" error="' + stringify(e) + '"');
			});
		}
	}
}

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
			// Database access
			const messageId = interaction.message?.id as string;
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
		// TODO: add more verbose logging
		console.log('level=error msg="There was an error while executing this command!" command="' + command.command?.name + '" error="' + JSON.stringify(error).replaceAll('"', '\'') + '"');
		await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
	}
});


// Log in to Discord with your client's token
const start = performance.now();
client.login(process.env['TOKEN']);
const end = performance.now();
console.log('level=info msg="login in took" data=' + (end - start) + 'ms');

// Function section, will be moved

async function addRemindee(interaction: ButtonInteraction<CacheType>) {
	// Check if used in '/show', parse messageId from footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);

	// Database access
	let messageId = interaction.message?.id as string;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
	}
	const userId = interaction.user.id;

	// Add to db
	await addReceiverToReminder(messageId, userId);
	await interaction.reply({ content: ':white_check_mark: You will be reminded of this.', ephemeral: true });
}

async function toggleDelivery(interaction: ButtonInteraction<CacheType>) {
	if (!interaction.message.editable) {
		await interaction.reply({ content: '❌ Bot does not have permissions in this channel.', ephemeral: true });
		return;
	}
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);
	let messageId = interaction.message?.id as string;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
	}
	const userId = interaction.user.id;

	// Check permissions
	const isOwner = await isUserReminderOwner(messageId, userId);
	if (!isOwner) {
		interaction.reply({ content: ':x: You are not the owner of the reminder, did not delete.', ephemeral: true });
		return;
	}

	const sendInOriginalChannel = await findAndToggleDelivery(messageId);

	interaction.message.edit({ content: getReminderHeaderText(userId, sendInOriginalChannel), allowedMentions: { users: [] } }).catch(() => {
		console.log('level=error msg="couldn\'t use button (missing permissions)"');
	});
	interaction.deferUpdate();
}

async function cancelReminder(interaction: ButtonInteraction<CacheType>) {
	if (!interaction.message.editable) {
		await interaction.reply({ content: '❌ Bot does not have permissions in this channel.', ephemeral: true });
		return;
	}

	// Check if used in '/show', parse messageId from footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);

	let messageId = interaction.message?.id as string;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
	}
	const userId = interaction.user.id;

	// Check permissions
	const isOwner = await isUserReminderOwner(messageId, userId);
	if (!isOwner) {
		// If user isnt the owner and also doesnt participate, return error message
		const isParticipant = await isUserReminderParticipant(messageId, userId);
		if (!isParticipant) {
			interaction.reply({ content: ':x: You do not participate, did not remove you.', ephemeral: true });
			return;
		} else {
			// If user isn't owner but does participate, remove user from reminder
			await removeUserFromReminder(messageId, userId);
			interaction.reply({ content: ':white_check_mark: Successfully removed you from this reminder.', ephemeral: true });
			return;
		}
	}

	// If user is the owner, delete reminder
	// Clear to db
	// TODO: update and get in same db call
	await setRemindersDone([messageId]);

	const reminder = await findReminderById(messageId);
	if (!reminder) {
		console.log('level=error msg="no reminder found." state="cancelReminder" param="' + messageId + '"');
		return;
	}
	const date = reminder.reminderDate;

	// Edit embed
	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⏳ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(date) },
			{ name: '\u200B', value: '\u200B' },
			{ name: 'Canceled', value: '❌ This reminder has been canceled' },

		)
		.setTimestamp(new Date());

	interaction.message.edit({ embeds: [reminderEmbed], components: [], allowedMentions: { users: [] } }).catch(() => {
		console.log('level=error msg="couldn\'t use button (missing permissions)" state="cancelReminder"');
	});
	interaction.deferUpdate();
}

async function refreshReminder(interaction: ButtonInteraction<CacheType>) {
	if (!interaction.message.editable) {
		await interaction.reply({ content: '❌ Bot does not have permissions in this channel.', ephemeral: true });
		console.log('level=trace button="refreshReminder" error="Bot does not have permissions in this channel." channel="' + interaction.channelId + '"');
		return;
	}

	// Check if used in '/show', parse messageId from footer
	const receivedEmbed = interaction.message.embeds[0];
	const embed = EmbedBuilder.from(receivedEmbed);

	let messageId = interaction.message?.id as string;
	let isOriginalMessage = true;
	if (embed.data.footer?.text) {
		messageId = embed.data.footer.text;
		isOriginalMessage = false;
	}
	const userId = interaction.user.id;

	const reminder = await findReminderById(messageId);
	if (!reminder) {
		console.log('level=error msg="no reminder found." state="refreshReminder" param="' + messageId + '"');
		return;
	}
	const date = reminder.reminderDate;


	const time = formattedDateTimeDifference(date);

	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⏳ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(date) },
			{ name: 'In', value: '🗓️ ' + time },
		)
		.setTimestamp(new Date());

	if (!isOriginalMessage) {
		reminderEmbed.setFooter({ text: messageId	 });
	}

	interaction.message.edit({ embeds: [reminderEmbed], allowedMentions: { parse: [] } });
	interaction.deferUpdate();
}

function checkAliveAndRestart() {
	console.log('checking alive...');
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
		// If bot is alive, reset check time back to 30 seconds
		checkAliveInterval = 30 * 1000;
	});
}
