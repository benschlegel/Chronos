import { Message } from 'discord.js';
import { promNumRequests } from '../monitoring/prometheus';
import { updateUserbase } from '../functions';

export async function handleDM(message: Message) {
	// Get content from message
	const reminder = message.content;
	console.log('DM received: ', reminder);
	const commandUserId = message.author.id;

	// Prometheus
	promNumRequests.inc({ remindme: 1 });
	updateUserbase(commandUserId);
	console.log('level=trace command="/remindme" userId=' + commandUserId + ' username="' + message.author.username + '"');
}
