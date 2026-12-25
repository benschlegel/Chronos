import { BaseInteraction, Channel, GuildBasedChannel, GuildMember, PermissionFlagsBits, PermissionResolvable, TextChannel } from 'discord.js';
import { emojiCharacters } from './emojiCharacters';

type colorType = 'text' | 'variable' | 'error';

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

	const stringIndex = '' + (index + 1);
	const emojiArray = [];
	for (let i = 0; i < stringIndex.length; i++) {
		emojiArray.push(emojiCharacters[stringIndex[i]]);
	}
	return emojiArray.join('');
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

/**
 * Formats a date
 * @param date the date to be converted
 * @returns date in 'day/month/year hour:minute' format
 */
export function formatDate(date: Date, locale = 'de-EN') {
	return date.toLocaleString([locale], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute:'2-digit' });
}

/**
 *
 * @param ms ms to be converted
 * @returns formated time (e.g. 2d3h30m), skips values if 0
 */
export function msToMHDMY(ms: number) {
	const totalMinutes = Math.floor(ms / 1000 / 60);
	const totalHours = Math.floor(totalMinutes / 60);
	const totalDays = Math.floor(totalHours / 24);
	const totalMonths = Math.floor(totalDays / 30);

	const minute = totalMinutes % 60;
	const hour = totalHours % 24;
	const day = totalDays % 30;
	const month = totalMonths % 12;
	const year = Math.floor(totalMonths / 12);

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
 * Stringifies input for logging
 * @param input what to stringify
 * @returns stringified result (replaces " with ')
 */
export function stringify(input: unknown) {
	// Errors don't have any enumerable properties and would end up as '{}'
	const value = input instanceof Error ? `${input.name}: ${input.message}` : input;
	return (JSON.stringify(value) ?? String(value)).replaceAll('"', '\'');
}

/**
 * Shortens a text to a maximum length (e.g. to fit into discord limits)
 */
export function truncate(text: string, maxLength: number) {
	if (text.length <= maxLength) return text;
	// Emojis consist of two characters, don't keep only the first half
	return text.slice(0, maxLength - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…';
}

/**
 * Checks if the bot is allowed to send messages in the channel of an interaction
 */
export function canPostInChannel(interaction: BaseInteraction) {
	if (!interaction.inGuild()) return true;
	return interaction.appPermissions.has(getPostPermissions(interaction.channel));
}

/**
 * Returns the permissions that are required to send messages in a channel
 */
export function getPostPermissions(channel: Channel | null) {
	return [PermissionFlagsBits.ViewChannel, channel?.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages];
}

/**
 * Checks if the bot is allowed to send messages in any channel of a server
 */
export function canPostIn(channel: GuildBasedChannel) {
	const permissions = channel.guild.members.me && channel.permissionsFor(channel.guild.members.me);
	return Boolean(permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]));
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
