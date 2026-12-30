import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handleBotInteraction } from '../src/handlers/interaction';
import { handleDM } from '../src/messageEvents/directMessage';
import { findShortcut, shortcuts } from '../src/messageEvents/shortcuts';
import { promNumCommands } from '../src/monitoring/prometheus';
import { getAllUserReminders } from '../src/utils/databaseAcces';
import { parseReminder } from '../src/utils/time';
import { createFakeDiscord, createId, customIds, DM_CHANNEL, getText } from './fakeDiscord';

let discord: ReturnType<typeof createFakeDiscord>;

beforeEach(() => {
	discord = createFakeDiscord();
});

afterEach(() => {
	vi.restoreAllMocks();
});

async function send(content: string, userId = createId()) {
	const reply = vi.fn();
	await handleDM({ id: createId(), channelId: DM_CHANNEL, author: { id: userId }, content, client: discord.client, reply } as any);
	const message = reply.mock.calls[0][0];
	return { ...message, components: (message.components ?? []).map((component: any) => component.toJSON()) };
}

async function press(customId: string, userId: string, message: any) {
	const start = discord.requests.length;
	await handleBotInteraction(discord.button(customId, { userId, inDM: true, message: { components: message.components, flags: 1 << 15 } }));
	return discord.requests[start].body;
}

describe('shortcuts', () => {
	test.each([
		['list', '/list-reminders'],
		['List ', '/list-reminders'],
		['/list-reminders', '/list-reminders'],
		['list my reminders', '/list-reminders'],
		['Show me all of my reminders!', '/list-reminders'],
		['show all', '/list-reminders'],
		['upcoming', '/daily-summary show'],
		['What’s coming up?', '/daily-summary show'],
		['show upcoming reminders', '/daily-summary show'],
		['/daily-summary', '/daily-summary show'],
		['Recently done', 'recently done'],
		['my settings', '/settings'],
		['/timezone', '/settings'],
		['Help!', '/help'],
		['/privacy', '/privacy'],
		['feedback', '/feedback'],
	])('%s', (input, command) => {
		expect(findShortcut(input)?.command).toBe(command);
	});

	test.each(['list groceries tomorrow', 'upcoming exam on friday', 'help mom at 6pm', 'show', 'show my', 'my', '', '?', '/', 'tomorrow', 'check settings in 2 hours'])('"%s" is not a shortcut', input => {
		expect(findShortcut(input)).toBeUndefined();
	});

	test('never replace something that would be a reminder', () => {
		const phrases = shortcuts.flatMap(shortcut => shortcut.phrases);
		expect(new Set(phrases).size).toBe(phrases.length);
		for (const phrase of phrases) {
			expect(findShortcut(phrase)?.phrases, phrase).toContain(phrase);
			expect(parseReminder(phrase, 'UTC').error, phrase).toBe('no-date');
		}
	});

	test('all of them can be answered', async () => {
		for (const { phrases: [phrase] } of shortcuts) {
			const { components, embeds } = await send(phrase);
			expect(components.length + (embeds?.length ?? 0), phrase).toBeGreaterThan(0);
		}
	});

	test('the list stays usable after opening a reminder', async () => {
		const userId = createId();
		const card = await send('call mom in 2 hours', userId);
		expect(customIds(card)).not.toContain('list-page');
		const [{ _id }] = await getAllUserReminders(userId);

		const list = await send('list', userId);
		expect(getText(list)).toContain('call mom');
		const opened = await press(`open-reminder:${ _id }`, userId, list);
		expect(opened.type).toBe(7);
		expect(customIds(opened.data)).toContain('list-page');
		const canceled = await press(`cancel-reminder:${ _id }`, userId, opened.data);
		expect(customIds(canceled.data)).toEqual(['restore-reminder', 'list-page']);
		const recent = await press('list-recent', userId, list);
		expect(recent.type).toBe(7);
		// other cards don't change
		const edited = await press(`restore-reminder:${ _id }`, userId, card);
		expect(customIds(edited.data)).not.toContain('list-page');
	});
});

describe('commands sent as text', () => {
	test('/remindme is not part of the text', async () => {
		const userId = createId();
		await send('/remindme reminder: call mom in 2 hours', userId);
		await send('/remindme water plants in 3 hours', userId);
		expect((await getAllUserReminders(userId)).map(({ reminderContent }) => reminderContent)).toEqual(['call mom', 'water plants']);
	});

	test('shortcuts are only mentioned if there is no date', async () => {
		expect((await send('whatever')).content).toContain('`list`');
		expect((await send('call mom yesterday')).content).not.toContain('`list`');
	});
});

test('logs and metrics contain what was used, but not by whom', async () => {
	const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
	const userId = createId();
	await send('list', userId);
	await send('call mom in 2 hours', userId);
	await handleBotInteraction(discord.command('daily-summary', [{ name: 'show', type: 1, options: [] }], { userId }));
	const [{ _id }] = await getAllUserReminders(userId);
	await handleBotInteraction(discord.button(`cancel-reminder:${ _id }`, { userId }));

	const output = log.mock.calls.join('\n');
	expect(output).toContain('/list-reminders');
	expect(output).toContain('/daily-summary show');
	expect(output).not.toMatch(/\d{17,20}|call mom/);
	const { values } = await promNumCommands.get();
	expect(values.map(({ labels }) => labels)).toContainEqual({ command: '/list-reminders', source: 'dm' });
	expect(JSON.stringify(values)).not.toContain(userId);
});
