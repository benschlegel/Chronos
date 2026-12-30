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

export function getEmojiFromIndex(index: number): string {
	if (index < 0) {
		return emojiCharacters[0];
	}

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

// day/month/year hour:minute
export function formatDate(date: Date, locale = 'de-EN') {
	return date.toLocaleString([locale], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute:'2-digit' });
}

// e.g. 2d3h30m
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

// used for logs, so ids of users, servers and channels are left out
export function stringify(input: unknown) {
	// errors have no enumerable properties
	const value = input instanceof Error ? `${input.name}: ${input.message}` : input;
	return (JSON.stringify(value) ?? String(value)).replaceAll('"', '\'').replace(/\b\d{17,20}\b/g, '<id>');
}

export function truncate(text: string, maxLength: number) {
	if (text.length <= maxLength) return text;
	// avoids splitting emojis
	return text.slice(0, maxLength - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…';
}

export function canPostInChannel(interaction: BaseInteraction) {
	if (!interaction.inGuild()) return true;
	return interaction.appPermissions.has(getPostPermissions(interaction.channel));
}

export function getPostPermissions(channel: Channel | null) {
	return [PermissionFlagsBits.ViewChannel, channel?.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages];
}

export function canPostIn(channel: GuildBasedChannel) {
	const permissions = channel.guild.members.me && channel.permissionsFor(channel.guild.members.me);
	return Boolean(permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]));
}

export function randomIntFromInterval(min: number, max: number) {
	return Math.floor(Math.random() * (max - min + 1) + min);
}

export function secondsToMs(seconds: number) {
	return seconds * 1000;
}

export function minutesToMs(minutes: number) {
	return minutes * 1000 * 60;
}

export function hoursToMs(hours: number) {
	return hours * 1000 * 60 * 60;
}
