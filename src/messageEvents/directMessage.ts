import { Message } from 'discord.js';
import { renderHelp } from '../components/help';
import { renderReminderCard } from '../components/reminderCard';
import { welcomeUser } from '../components/welcome';
import { promNumRequests } from '../monitoring/prometheus';
import { getUserSettings } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { logInfo } from '../utils/logHelpers';
import { hasTooManyReminders, renderParseError, resolveTimezone, saveAndConfirm, tooManyText } from '../utils/reminders';
import { parseReminder } from '../utils/time';

export async function handleDM(message: Message) {
	const userId = message.author.id;
	if (/^\/?help[!?.]*$/i.test(message.content.trim())) {
		await message.reply(renderHelp(message.client));
		return;
	}
	promNumRequests.inc({ remindme: 1 });
	logInfo(`command="direct message" userId="${ userId }"`);

	const { timezone, timezoneHint } = await resolveTimezone(userId);
	const { reminder: parsed, error } = parseReminder(message.content, timezone);
	if (error !== undefined) {
		await message.reply({ ...renderParseError(error), allowedMentions: { parse: [] } });
		return;
	}
	if (await hasTooManyReminders(userId)) {
		await message.reply(tooManyText);
		return;
	}

	const reminder: CreateReminder = {
		_id: message.id,
		channelId: message.channelId,
		guildId: null,
		receiverIds: [userId],
		...parsed,
		sendInOriginalChannel: false,
		isComplete: false,
	};
	if ((await getUserSettings(userId))?.isUntilDoneByDefault) reminder.untilDone = true;
	await saveAndConfirm(reminder, () => message.reply(renderReminderCard(reminder, 'dm', userId, timezoneHint)));
	await welcomeUser(userId, timezoneHint, welcome => message.reply(welcome));
}
