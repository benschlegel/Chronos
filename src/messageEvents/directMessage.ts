import { Message } from 'discord.js';
import { renderReminderCard } from '../components/reminderCard';
import { welcomeUser } from '../components/welcome';
import { promNumRequests, trackActiveUser, trackCommand } from '../monitoring/prometheus';
import { getUserSettings } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { hasTooManyReminders, renderParseError, resolveTimezone, saveAndConfirm, tooManyText } from '../utils/reminders';
import { parseReminder } from '../utils/time';
import { findShortcut } from './shortcuts';

const shortcutHint = '\n-# To see what you already have, send `list` or `upcoming`. Send `help` for everything else.';

export async function handleDM(message: Message) {
	const userId = message.author.id;
	trackActiveUser(userId);
	const shortcut = findShortcut(message.content);
	if (shortcut) {
		trackCommand(shortcut.command, 'dm');
		await message.reply(await shortcut.render(userId, message.client));
		return;
	}
	promNumRequests.inc({ remindme: 1 });
	trackCommand('/remindme', 'dm');

	// commands are sent as text if they weren't picked from the menu
	const text = message.content.replace(/^\s*\/remindme\b\s*(?:reminder:\s*)?/i, '');
	const { timezone, timezoneHint } = await resolveTimezone(userId);
	const { reminder: parsed, error } = parseReminder(text, timezone);
	if (error !== undefined) {
		const reply = renderParseError(error);
		if (error === 'no-date') reply.content += shortcutHint;
		await message.reply({ ...reply, allowedMentions: { parse: [] } });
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
