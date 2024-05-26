import { Message } from 'discord.js';
import { promNumRequests } from '../monitoring/prometheus';
import { createReminderFromMessage, getReminderHeaderText, interactionToRemindmeButtons, stringToReminder, stringToReminderEmbed, stringify, updateUserbase } from '../utils/functions';
import { logDebug, logError, logInfo, logTrace } from '../utils/logHelpers';
import chalk from 'chalk';

export async function handleDM(message: Message) {
	logTrace(`msg="Direct message received." id="${ message.author.id }"`);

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
		logError(`msg="couldn't send command reply." state="remindme" dmBased="true" error="${ stringify(err) }"`);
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
	logInfo(`${chalk.bgBlue('command')}="${chalk.blue('/remindme')}" userId="${ commandUserId }"`);
}
