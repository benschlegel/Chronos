import { Client } from 'discord.js';
import { renderPrivacy } from '../commands/privacy';
import { buttonRow, feedbackButton } from '../components/buttons';
import { renderHelp } from '../components/help';
import { createContainer, layoutMessage, textBlock } from '../components/layout';
import { renderRecentList } from '../components/recentReminders';
import { renderReminderList } from '../components/reminderList';
import { renderSettings } from '../components/settings';
import { promNumRequests, updateUserbase } from '../monitoring/prometheus';
import { renderSummary } from '../utils/summary';

interface Shortcut {
	command: string;
	// without "show", "my" etc.
	phrases: string[];
	render: (userId: string, client: Client) => Promise<object> | object;
}

// phrases can't contain a date, those are reminders
export const shortcuts: Shortcut[] = [
	{
		command: '/list-reminders',
		phrases: ['list', 'all', 'reminders', 'list reminders', 'reminder list'],
		render: userId => {
			promNumRequests.inc({ listReminders: 1 });
			updateUserbase(userId);
			return renderReminderList(userId, 1);
		},
	},
	{
		command: '/daily-summary show',
		phrases: ['upcoming', 'upcoming reminders', 'coming up', 'whats coming up', 'whats next', 'whats up next', 'summary', 'daily summary', 'overview', 'agenda'],
		render: async userId => (await renderSummary(userId, false)).message,
	},
	{
		command: 'recently done',
		phrases: ['recent', 'recent reminders', 'recently done', 'history'],
		render: userId => renderRecentList(userId),
	},
	{
		command: '/settings',
		phrases: ['settings', 'options', 'preferences', 'timezone', 'time zone', 'snooze presets', 'snooze buttons'],
		render: userId => renderSettings(userId),
	},
	{
		command: '/help',
		phrases: ['help', 'commands', 'menu', 'start', 'hi', 'hello', 'hey'],
		render: (_, client) => renderHelp(client),
	},
	{
		command: '/privacy',
		phrases: ['privacy', 'data', 'delete my data'],
		render: userId => renderPrivacy(userId),
	},
	{
		command: '/feedback',
		phrases: ['feedback', 'send feedback'],
		// forms can only be opened by a button
		render: () => layoutMessage(createContainer().addTextDisplayComponents(textBlock('💌 Do you have an idea, or is something not working?')), [buttonRow(feedbackButton())]),
	},
];

const byPhrase = new Map(shortcuts.flatMap(shortcut => shortcut.phrases.map(phrase => [phrase, shortcut] as const)));

const FILLER_REGEX = /^(?:(?:show|open|see|view|list) )?(?:me )?(?:all )?(?:of )?(?:my )?(?=.)/;

// only if it's the whole message, so "list groceries tomorrow" is still a reminder
export function findShortcut(input: string) {
	const text = input.trim().toLowerCase()
		.replace(/^\//, '')
		// phones write ’ instead of '
		.replace(/['’‘]/g, '')
		.replace(/[!?.…\s]+$/, '')
		.replace(/[-_\s]+/g, ' ');
	return byPhrase.get(text) ?? byPhrase.get(text.replace(FILLER_REGEX, ''));
}
