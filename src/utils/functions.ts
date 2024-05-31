import { APIEmbedField, CacheType, ChatInputCommandInteraction, EmbedBuilder, GuildMember, InteractionReplyOptions, Message, PermissionFlagsBits, PermissionResolvable, TextChannel } from 'discord.js';
import { activeReminderAmountGauge, userbaseGauge, userbaseTimeGauge } from '../monitoring/prometheus';
import { addToUserbase, createReminder } from './databaseAcces';
import { CreateReminder, TempReminder as ParsedReminder } from './DBTypes';
import { emojiCharacters } from './emojiCharacters';
import * as chrono from 'chrono-node';
import { buttonRow1DMReminder, buttonRow2, buttonRow1 } from '../components/buttons';
import { OriginalReminderEmbed } from '../components/embeds';
import { logDebug, logTrace } from './logHelpers';

export const MAX_ITEMS_PER_PAGE = 4;


type colorType = 'text' | 'variable' | 'error'

const themeColors = {
	text: '#ff8e4d',
	variable: '#ff624d',
	error: '#f5426c',
};

export const getThemeColor = (color: colorType) => Number(`0x${themeColors[color].substring(1)}`);

export const checkPermissions = (member: GuildMember, permissions: Array<PermissionResolvable>) => {
	const neededPermissions: PermissionResolvable[] = [];
	permissions.forEach(permission => {
		if (!member.permissions.has(permission)) neededPermissions.push(permission);
	});
	if (neededPermissions.length === 0) return null;
	return neededPermissions.map(p => {
		if (typeof p === 'string') return p.split(/(?=[A-Z])/).join(' ');
		else return Object.keys(PermissionFlagsBits).find(k => Object(PermissionFlagsBits)[k] === p)?.split(/(?=[A-Z])/).join(' ');
	});
};

export const sendTimedMessage = (message: string, channel: TextChannel, duration: number) => {
	channel.send(message)
		.then(m => setTimeout(async () => (await channel.messages.fetch(m)).delete(), duration));
	return;
};

/**
 * Converts an index to the corresponding emoji/s (e.g. index: 0 -> 1️⃣, 11 -> 1️⃣2️⃣)
 * @param index array index or number to be converted to an emoji
 * @returns the corresponding emoji/s of (index + 1) or
 */
export function getEmojiFromIndex(index: number): string {
	// Return 0 if invalid index
	if (index < 0) {
		return emojiCharacters[0];
	}

	// If index can be displayed using 1 digit, return it
	if (index < 9) {
		return emojiCharacters[index + 1];
	}

	// TODO: fix last digit + 1 to convert index to correct emoji
	const stringIndex = '' + index;
	const emojiArray = [];
	for (let i = 0; i < stringIndex.length; i++) {
		emojiArray.push(emojiCharacters[stringIndex[i]]);
	}
	return emojiArray.join();
}

/**
 * Converts an index to the corresponding emoji/s (e.g. index: 0 -> 1️⃣, 11 -> 1️⃣2️⃣)
 * @param index array index or number to be converted to an emoji
 * @param choice used to return special emojis instead (like ✅ ❌ for "yes"/"no")
 * @returns the corresponding emoji/s of (index + 1) or
 */
export function getEmojiFromIndexWithChoice(index: number, choice?: string): string {
	if (choice) {
		switch (choice.toLowerCase()) {
		case 'yes': {
			return '✅';
		}
		case 'no': {
			return '❌';
		}
		}
	}
	return getEmojiFromIndex(index);
}

export function getReminderHeaderText(userId: string, sendInOriginalChannel: boolean) {
	let headerText = `⚡ <@${userId}> started this reminder.\n`;
	headerText += 'using `Delete reminder` will remove you from the reminder, if you didn\'t start it.\n\n';
	headerText += '🔄 This button will update remaining time.\n';
	if (sendInOriginalChannel) {
		headerText += '✉️ This reminder will be delivered in this channel.';
	} else {
		headerText += '✉️ This reminder will be delivered via DM.';
	}
	return headerText;
}

export function remindersToEmbedFields(reminders: CreateReminder[], currentPage: number): APIEmbedField[] {
	// Generate all fields
	const fields: APIEmbedField[] = [
		{ name: '📚 Reminders:', value: 'Your active reminders:' },
		{ name: '\u200B', value: '\u200B' },
	];

	if (reminders.length === 0) {
		fields.push({ name: 'Info', value: 'use `/remindme` to start new reminders.' });
	} else {
		// Add reminder entries
		for (let i = 0; i < reminders.length; i++) {
			const value = '`' + reminders[i].reminderContent + '`\n' + '*' + formatDate(reminders[i].reminderDate) + '*';

			// Add page to get correct emoji index
			// e.g. first entry on page 2 should be "5", if MAX_PER_PAGE is set to 4

			// currentPage - 1 to start count at 1
			// e.g. first entry on first page: (1-1) * 4 + 0 => index 0
			const emojiIndex = ((currentPage - 1) * MAX_ITEMS_PER_PAGE) + i;
			fields.push({ name: getEmojiFromIndex(emojiIndex) + ' Reminder', value: value });
		}
	}

	return fields;
}

/**
 * Tries to update the userbase prom gauge with an id. If id is already contained, no changes will be made.
 * @param id user id to be added/checked
 */
export function updateUserbase(id: string) {
	const endUserbaseTimer = userbaseTimeGauge.startTimer();
	addToUserbase(id).then((updateResult) => {
		if (updateResult.modifiedCount > 0) {
			userbaseGauge.inc(1);
		}
		endUserbaseTimer();
	});
}

/**
 * Returns footer text (e.g. "Page 1/2")
 * @param userId which user to get footerText for
 * @param newPageIndex what the new page index should be
 * @returns formatted footer text
 */
export async function getReminderListFooterText(userId: string, newPageIndex: number, maxReminders: number) {
	let footerText = 'Page ' + newPageIndex + '/';
	footerText += maxReminders;
	return footerText;
}

/**
 * Formats a date
 * @param date the date to be converted
 * @returns date in 'day/month/year hour:minute' format
 */
export function formatDate(date: Date, locale = 'de-EN') {
	return date.toLocaleString([locale], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute:'2-digit' });
}

/**
 * Calculates the time difference between now and the date parameter.
 * @param date date to calculate the time difference to
 * @returns formatted time difference (e.g. 2h30m)
 */
export function formattedDateTimeDifference(date: Date) {
	const now = new Date();
	let difference = date.getTime() - now.getTime();

	// fix time difference when not displaying seconds
	// e.g. time between 18:13:02 and 18:17:00 should be 4m, not 3m
	const seconds = msToSeconds(difference);

	if (seconds > 0) {
		// add remaining seconds to get to full minute
		difference += ((60 - seconds) * 1000);
	}

	// Return formatted string
	return msToMHDMY(difference);
}

function msToSeconds(ms: number) {
	return Math.floor(ms / 1000) % 60;
}

/**
 *
 * @param ms ms to be converted
 * @returns formated time (e.g. 2d3h30m), skips values if 0
 */
export function msToMHDMY(ms: number) {
	let month,
		day,
		hour,
		minute,
		second;

	second = Math.floor(ms / 1000);
	minute = Math.floor(second / 60);
	second = second % 60;
	hour = Math.floor(minute / 60);
	minute = minute % 60;
	day = Math.floor(hour / 24);
	hour = hour % 24;
	month = Math.floor(day / 30);
	day = day % 30;
	const year = Math.floor(month / 12);
	month = month % 12;

	let output = '';
	if (year > 0) {
		output += year + 'y';
	}
	if (month > 0) {
		output += month + 'M';
	}
	if (day > 0) {
		output += day + 'd';
	}
	if (hour > 0) {
		output += hour + 'h';
	}
	if (!(month > 0) && minute !== 0) {
		output += minute + 'm';
	}
	return output;

}

/**
 * Stringifies input
 * @param input what to stringify
 * @returns stringified result (replaces " with ')
 */
export function stringify(input: any) {
	return JSON.stringify(input).replaceAll('"', '\'');
}

export function randomIntFromInterval(min: number, max: number) { // min and max included
	return Math.floor(Math.random() * (max - min + 1) + min);
}

/**
 * Converts seconds to ms (e.g. seconds(3.5) => 3500)
 * @param seconds how many seconds to convert to milliseconds
 */
export function secondsToMs(seconds: number) {
	return seconds * 1000;
}

/**
 * Converts minutes to ms (e.g. minutes(3.5) => 210000)
 * @param minutes how many minutes to convert to milliseconds
 */
export function minutesToMs(minutes: number) {
	return minutes * 1000 * 60;
}

/**
 * Converts hours to ms (e.g. hours(3.5) => 12600000)
 * @param hours how many hours to convert to milliseconds
 */
export function hoursToMs(hours: number) {
	return hours * 1000 * 60 * 60;
}

/**
 * Parses a string to reminder (used in /remindme and dm command)
 * also replies with error message (via interaction), if anything goes wrong
 */
export async function stringToReminder(reminderInput: string, interaction: Message | ChatInputCommandInteraction<CacheType>) {
	// Parse to chrono
	const chronoResult = chrono.parse(reminderInput);

	// TODO: move this out, handle error outside of this function (return undefined and handle)
	if (chronoResult.length === 0) {
		await interaction.reply({ content: 'There was an error while executing this command.\nCould not find valid date for reminder.', ephemeral: true });
		return undefined;
	}

	const reminderDate = chronoResult[0].date();
	reminderDate.setSeconds(0);

	// Get date text (e.g. "in 2 hours" and remove it from original promt), then trim trailing/leading whitespace
	const timeRemainingText = chronoResult[0].text;
	const reminderContent = reminderInput.replace(timeRemainingText, '').trim();
	logTrace(`message="Parsing reminder date." dateText="${ timeRemainingText }"`);

	const reminder: ParsedReminder = {
		reminderContent: reminderContent,
		reminderDate: reminderDate,
	};

	return reminder;
}

/**
 * Converts a "CreateReminder" to the appropriate embed
 * @param reminder reminder to be converted
 * @returns finished embed
 */
export function stringToReminderEmbed(reminder: ParsedReminder): EmbedBuilder {
	const reminderEmbed = EmbedBuilder.from(OriginalReminderEmbed)
		.addFields(
			{ name: '⏳ Reminder:', value: reminder.reminderContent ?? 'no name provided' },
			{ name: '\u200B', value: '\u200B' },
			{ name:  'Date', value: '📅 ' + formatDate(reminder.reminderDate) },
			{ name: 'In', value: '🗓️ ' + formattedDateTimeDifference(reminder.reminderDate) },
		)
		.setTimestamp(new Date());

	return reminderEmbed;
}

export function interactionToRemindmeButtons(isDMBased: boolean) {
	const components: InteractionReplyOptions['components'] = [];

	// Use different buttons in dm/channel
	if (isDMBased) {
		components.push(buttonRow1DMReminder, buttonRow2);
	} else {
		components.push(buttonRow1, buttonRow2);
	}

	return components;
}

/**
 *
 * @param message Message to create reminder from (used for messageId, channelId, etc)
 * @param reminder TempReminder to create reminder from
 * @param userId what user started command
 * @param mention if reminder contains mention
 */
export async function createReminderFromMessage(message: Message, reminder: ParsedReminder, userId: string, mention?: string) {
	// Update prometheus (-1, one reminder got sent)
	activeReminderAmountGauge.inc(1);

	const newReminder: CreateReminder = {
		_id: message.id,
		channelId: message.channelId,
		receiverIds: [userId],
		reminderContent: reminder.reminderContent,
		reminderDate: reminder.reminderDate,
		sendInOriginalChannel: false,
		isComplete: false,
	};

	// Set optional mention if exists
	if (mention) {
		newReminder.mention = mention;
		newReminder.sendInOriginalChannel = true;
	}

	logDebug(`msg="creating new reminder" data="${stringify({ date: formatDate(newReminder.reminderDate) })}" user="${userId}"`);
	createReminder(newReminder);
}
