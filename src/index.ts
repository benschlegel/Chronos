// Require the necessary discord.js classes
import { ActionRowBuilder, APIEmbed, APIEmbedField, Client, Collection, EmbedBuilder, Events, GatewayIntentBits, InteractionType, JSONEncodable, ModalActionRowComponentBuilder, ModalBuilder, TextChannel, TextInputBuilder, TextInputStyle } from 'discord.js';
import { ButtonCustomID, ModalCustomID, SlashCommand } from './types';
import { readdirSync } from 'fs';
import { join } from 'path';
import { Choice, CreateReminder } from './utils/DBTypes';
import { addChoice, addReceiverToReminder, clearChoices, findDueReminders, getChoices, getFullChoice, isUserReminderOwner, setChoice, setRemindersDone } from './utils/databaseAcces';
import { getEmojiFromIndexWithChoice, randomIntFromInterval } from './functions';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const process = require('process');

// Deletes all polls that are finished once per hour
// Start setInterval on full minutes (so reminders are accurate)
const currSeconds = new Date().getSeconds();

// 60 - currSeconds to get seconds until full minute
// multiply by 1000 to get ms and add 1000ms to make filtering db easier
// const timeout = ((60 - currSeconds) * 1000) + 1000;
const timeout = 1000;
console.log('waiting for: ' + timeout);

setTimeout(() => {
	// Trigger all reminders that are due
	console.log('triggering timeout');
	setInterval(sendReminders, (30 * 1000));
}, timeout);

// Create a new client instance
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers] });

// When the client is ready, run this code (only once)
// We use 'c' for the event parameter to keep it separate from the already defined 'client'
client.once(Events.ClientReady, c => {
	console.log(`Ready! Logged in as ${c.user.tag}`);
});

// TODO: rename reminder attributes
// TODO: sekunden runden

function sendReminders() {
	console.log('sending reminder...');
	findDueReminders().then((reminders) => {
		console.log('all due reminders: ', reminders);
		const reminderIds = reminders.map(reminder => reminder._id);
		for (const reminder of reminders) {
			sendReminder(reminder);
			setRemindersDone(reminderIds);
		}
	});
}

function sendReminder(reminder: CreateReminder) {
	// Check if bot should send dm or in original channel
	if (reminder.sendInOriginalChannel) {
		// Convert all ids to discord "@" tags to be used in the message later
		const discordTags: string[] = [];
		for (const receiverId of reminder.receiverIds) {
			discordTags.push('<@' + receiverId + '>');
		}
		const channel = client.channels.cache.get(reminder.channelId) as TextChannel;
		channel.send('calling you about your extended car warranty: "' + reminder.reminderContent + '"\n\n' + discordTags.join('\n'));
	} else {
		for (const receiverId of reminder.receiverIds) {
			client.users.send(receiverId, 'calling you about your extended car warranty: "' + reminder.reminderContent + '"');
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

client.on('interactionCreate', async interaction => {
	if (interaction.isButton()) {
		if (interaction.customId === 'add-text-choice' as ButtonCustomID) {
			// Database vars
			const messageId = interaction.message?.id as string;
			const fullChoice = await getFullChoice(messageId);

			// Dont reroll choice if already complete
			if (fullChoice?.isComplete === true) {
				await interaction.reply({ content: ':warning: Choice has already been decided, start a new one to add choices.\n:x: Did not complete action.', ephemeral: true });
				return;
			}
			const modal = new ModalBuilder()
				.setCustomId('text-option-modal' as ModalCustomID)
				.setTitle('Add new choice...')
				.addComponents([
					new ActionRowBuilder<ModalActionRowComponentBuilder>().addComponents(
						new TextInputBuilder()
							.setCustomId('verification-input')
							.setLabel('Choice:')
							.setStyle(TextInputStyle.Short)
							.setPlaceholder('New choice...')
							.setValue('')
							.setRequired(true),
					),
				]);

			await interaction.showModal(modal);
		} else if (interaction.customId === 'add-remindee' as ButtonCustomID) {
			// Database access
			const messageId = interaction.message?.id as string;
			const userId = interaction.user.id;

			// Add to db
			await addReceiverToReminder(messageId, userId);
			// Reply to user
			await interaction.reply({ content: ':white_check_mark: Successfully added you to this reminder', ephemeral: true });
		} else if (interaction.customId === 'edit-reminder' as ButtonCustomID) {
			// Database access
			const messageId = interaction.message?.id as string;
		} else if (interaction.customId === 'cancel-reminder' as ButtonCustomID) {
			const messageId = interaction.message?.id as string;
			const userId = interaction.user.id;

			// Check permissions
			const isOwner = await isUserReminderOwner(messageId, userId);
			if (!isOwner) {
				interaction.reply({ content: ':x: You are not the owner of the reminder, did not delete.', ephemeral: true });
				return;
			}

			// Clear to db
			await setRemindersDone([messageId]);
			// Reply to user
			await interaction.reply({ content: ':white_check_mark: Successfully deleted reminder', ephemeral: true });
			// TODO: edit embed
		}
	}

	// Gets executed after modal submit
	if (interaction.type === InteractionType.ModalSubmit) {
		if (interaction.customId === 'text-option-modal' as ModalCustomID) {
			// Response from modal input field
			const response = interaction.fields.getTextInputValue('verification-input');

			// Database access
			const messageId = interaction.message?.id as string;
			const newChoice: Choice = { updateId: messageId, name: response };
			await addChoice(newChoice);
			const choices = await getChoices(messageId) as string[];
			const fullChoice = await getFullChoice(messageId);
			const choiceTitle = 'test';
			// Fill in static fields
			const newFields: APIEmbedField[] = [
				{ name: '\u200B', value: '\u200B' },
				{ name: '📊 Prompt', value: choiceTitle },
				{ name: '\u200B', value: '\u200B' },
			];

			// Add choices
			for (let i = 0; i < choices.length; i++) {
				newFields.push({ name: getEmojiFromIndexWithChoice(i, choices[i]) + ' Choice', value: choices[i] });
			}

			// Get old embed
			const receivedEmbed = interaction.message?.embeds[0] as APIEmbed | JSONEncodable<APIEmbed>;
			const choiceEmbed = EmbedBuilder.from(receivedEmbed)
				.setDescription('*⚡ click "Make choice" button to start decision*')
				.setFields([])
				.addFields(
					newFields,
				);

			// Edit original message
			interaction.message?.edit({
				embeds: [
					choiceEmbed,
				],
			});

			// Modal doesnt close unless defer update gets called
			interaction.deferUpdate();
		}
	}
	if (!interaction.isCommand()) return;

	const command = client.slashCommands.get(interaction.commandName);

	if (!command) return;

	try {
		await command.execute(interaction);
	} catch (error) {
		console.error(error);
		await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
	}
});


// Log in to Discord with your client's token
client.login(process.env['TOKEN']);
