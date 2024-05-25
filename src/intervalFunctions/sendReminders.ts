import { EmbedBuilder, TextBasedChannel, TextChannel } from 'discord.js';
import { client } from '../index';
import { OriginalReminderEmbed } from '../components/embeds';
import { stringify, formatDate } from '../functions';
import { deleteReminders, findDueReminders, setReminderDone, setRemindersDone } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { sentReminderAmountGauge, reminderTimeGauge, activeReminderAmountGauge } from '../monitoring/prometheus';
import { deleteReminderButton } from '../components/buttons';

let doneIDs: string[] = [];
/**
 * Searches for all due reminders of all users,
 * then sends all out that are due
 */
export async function sendReminders() {
	console.log('level=info msg="sending reminders now"');

	// Start timer
	const endFind = reminderTimeGauge.startTimer({ find: 'find' });
	findDueReminders().then(async (reminders) => {
		// Log to prometheus
		endFind();

		// Return if no reminders found, log prom
		if (reminders.length === 0) {
			reminderTimeGauge.set({ send: 'send' }, 0);
			reminderTimeGauge.set({ delete: 'delete' }, 0);
			return;
		}

		// Start send timer
		const endSend = reminderTimeGauge.startTimer({ send: 'send' });
		const reminderAmount = reminders.length;
		sentReminderAmountGauge.set(reminderAmount);

		console.log('level=debug msg="all due reminders" reminders="' + stringify(reminders) + '"');
		let promises: Promise<any>[] = [];
		for (const reminder of reminders) {
			promises = [...promises, ...sendReminder(reminder)];
		}

		// Log time after all reminders
		Promise.allSettled(promises).then(() => {
			endSend();

			// Don't call db if no reminders to delete
			if (doneIDs.length === 0) {
				// Log to prometheus
				reminderTimeGauge.set({ delete: 'delete' }, 0);
				return;
			}

			// Delete all reminders that were sent
			const endDelete = reminderTimeGauge.startTimer({ delete: 'delete' });
			deleteReminders(doneIDs).then(() => {
				// Log to prometheus
				endDelete();

				// Reset ids
				doneIDs = [];
			});
		});
	});
}

function sendReminder(reminder: CreateReminder): Promise<any>[] {
	// Create embed
	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⌛ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(reminder.reminderDate) },
		).setTimestamp(new Date());

	// TODO: make optional in config
	// Delete original message before sending out reminder
	(client.channels.cache.get(reminder.channelId) as TextBasedChannel).messages.delete(reminder._id);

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

		const text = 'Reminder: ' + reminder.reminderContent + '\n' + discordTags.join('\n');

		// Send response
		const promise = channel.send(
			{ content: text,
				embeds: [
					reminderEmbed,
				],
				components: [deleteReminderButton],
			}).then(msg => {
			console.log('level=debug command="sendReminder" reminderTitle="' + reminder.reminderContent + '" delivery=channel mentions="' + msg.mentions.parsedUsers + '"');
			// setReminderDone(reminder._id);

			// Add to ids to be deleted
			doneIDs.push(reminder._id);

			// Update prometheus (-1, one reminder got sent)
			activeReminderAmountGauge.dec(1);
		}).catch((e) => {
			console.log('level=error state=sendReminder param="' + stringify(reminder) + '" msg="couldn\'t send message (in channel)" id="' + channel + '" error="' + stringify(e) + '"');
		});

		return [promise];
	} else {
		// Send in DM

		const promises = [];
		for (const receiverId of reminder.receiverIds) {
			const text = 'Reminder: ' + reminder.reminderContent;
			// Send response
			const promise = client.users.send(receiverId,
				{ content: text,
					embeds: [
						reminderEmbed,
					],
					components: [deleteReminderButton],
				}).then(msg => {
				console.log('level=debug command="sendReminder" reminderTitle="' + reminder.reminderContent + '" id="' + receiverId + '" delivery=DM mentions="' + msg.mentions.parsedUsers + '"');
				// setReminderDone(reminder._id);

				// Add to ids to be deleted
				doneIDs.push(reminder._id);

				// Update prometheus (-1, one reminder got sent)
				activeReminderAmountGauge.dec(1);
			}).catch((e) => {
				console.log('level=error state=sendReminder param="' + stringify(reminder) + '" msg="couldn\'t send message (in DM)" id="' + receiverId + '" error="' + stringify(e) + '"');
			});

			// Add to promises
			promises.push(promise);
		}
		return promises;
	}
}
