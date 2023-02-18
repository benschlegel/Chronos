import chalk from 'chalk';
import { APIEmbedField, GuildMember, PermissionFlagsBits, PermissionResolvable, TextChannel } from 'discord.js';
import { userbaseGauge, userbaseTimeGauge } from './monitoring/prometheus';
import { addToUserbase } from './utils/databaseAcces';
import { CreateReminder } from './utils/DBTypes';
import { emojiCharacters } from './utils/emojiCharacters';

export const MAX_ITEMS_PER_PAGE = 4;


type colorType = 'text' | 'variable' | 'error'

const themeColors = {
	text: '#ff8e4d',
	variable: '#ff624d',
	error: '#f5426c',
};

export const getThemeColor = (color: colorType) => Number(`0x${themeColors[color].substring(1)}`);

// eslint-disable-next-line no-shadow
export const color = (color: colorType, message: any) => {
	return chalk.hex(themeColors[color])(message);
};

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
export function formatDate(date: Date) {
	return date.toLocaleString([], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute:'2-digit' });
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
function msToMHDMY(ms: number) {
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
