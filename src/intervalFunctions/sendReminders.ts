import { EmbedBuilder, TextChannel } from 'discord.js';
import { client } from '../index';
import { OriginalReminderEmbed } from '../components/embeds';
import { stringify, formatDate } from '../functions';
import { findDueReminders, setReminderDone, setRemindersDone } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { sentReminderAmountGauge, reminderTimeGauge, activeReminderAmountGauge } from '../monitoring/prometheus';

/**
 * Searches for all due reminders of all users,
 * then sends all out that are due
 */
export async function sendReminders() {
	console.log('level=info msg="sending reminders now"');

	// TODO: maybe remove regular logging
	// Start timer
	const endHistogramSend = reminderTimeGauge.startTimer({ send: 'send' });
	const endHistogramFind = reminderTimeGauge.startTimer({ find: 'find' });
	findDueReminders().then(async (reminders) => {
		// Log to prometheus
		endHistogramFind();
		const reminderAmount = reminders.length;
		sentReminderAmountGauge.set(reminderAmount);

		console.log('level=debug msg="all due reminders" reminders="' + stringify(reminders) + '"');
		let promises: Promise<any>[] = [];
		for (const reminder of reminders) {
			promises = [...promises, ...sendReminder(reminder)];
		}

		// Log time after all reminders
		Promise.allSettled(promises).then(() => {
			// Log to prometheus
			endHistogramSend();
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

	// Check if bot should send dm or in original channel
	if (reminder.sendInOriginalChannel) {
		// Convert all ids to discord "@" tags to be used in the message later
		const discordTags: string[] = [];
		for (const receiverId of reminder.receiverIds) {
			discordTags.push('<@' + receiverId + '>');
		}

		const channelEnd = reminderTimeGauge.startTimer({ getChannel: 'getChannel' });
		const channel = client.channels.cache.get(reminder.channelId) as TextChannel;
		channelEnd();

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
			}).then(msg => {
			console.log('level=trace command="sendReminder" reminderTitle="' + reminder.reminderContent + '" delivery=channel mentions="' + msg.mentions.parsedUsers + '"');
			setReminderDone(reminder._id);

			// Update prometheus (-1, one reminder got sent)
			activeReminderAmountGauge.dec(1);
		}).catch((e) => {
			console.log('level=error state=sendReminder param="' + stringify(reminder) + '" msg="couldn\'t send message (in channel)" id="' + channel + '" error="' + stringify(e) + '"');
		});

		return [promise];
	} else {
		const promises = [];
		for (const receiverId of reminder.receiverIds) {
			const text = 'Reminder: ' + reminder.reminderContent;
			// Send response
			const promise = client.users.send(receiverId,
				{ content: text,
					embeds: [
						reminderEmbed,
					],
				}).then(msg => {
				console.log('level=trace command="sendReminder" reminderTitle="' + reminder.reminderContent + '" id="' + receiverId + '" delivery=DM mentions="' + msg.mentions.parsedUsers + '"');
				setReminderDone(reminder._id);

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
