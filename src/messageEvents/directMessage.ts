import { Message } from 'discord.js';
import { promNumRequests } from '../monitoring/prometheus';
import { createReminderFromMessage, getReminderHeaderText, interactionToRemindmeButtons, stringToReminder, stringToReminderEmbed, stringify, updateUserbase } from '../functions';

export async function handleDM(message: Message) {
	// Get content from message
	const reminder = message.content;
	const commandUserId = message.author.id;

	// Parse reminder from message
	const parsedReminder = await stringToReminder(reminder, message);
	if (!parsedReminder) return;

	// Create reply embed
	const reminderEmbed = stringToReminderEmbed(parsedReminder);
	const components = interactionToRemindmeButtons(true);

	message.reply({
		content: getReminderHeaderText(commandUserId, false),
		embeds: [
			reminderEmbed,
		],
		components: components,
		allowedMentions: { parse: [] },
	}).catch((err) => {
		console.log('level=error msg="couldn\'t send command reply." state="remindme" dmBased="true" error="' + stringify(err) + '"');
	}).then(msg => {
		if (!msg) {
			return;
		}

		// Create reminder
		createReminderFromMessage(msg, parsedReminder, commandUserId);
	});
	// createReminderFromMessage(message, parsedReminder, commandUserId);

	// Prometheus
	promNumRequests.inc({ remindme: 1 });
	updateUserbase(commandUserId);
	console.log('level=trace command="/remindme" userId=' + commandUserId + ' username="' + message.author.username + '"');
}
