import { Collection } from 'mongodb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handleBotInteraction } from '../src/handlers/interaction';
import { MAX_NAGS, NAG_INTERVAL, sendNags } from '../src/intervalFunctions/sendNags';
import { sendReminders } from '../src/intervalFunctions/sendReminders';
import { handleDM } from '../src/messageEvents/directMessage';
import { createReminder, findReminderById, getAllUserReminders, getGuildSettings, getUserSettings, updateUserSettings } from '../src/utils/databaseAcces';
import { CreateReminder } from '../src/utils/DBTypes';
import { ALICE, BOB, CHANNEL, createFakeDiscord, createId, customIds, getComponents, getText, GUILD } from './fakeDiscord';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Recurring reminders use full minutes
const fullMinute = (time: number) => new Date(Math.floor(time / 60_000) * 60_000);
const EPHEMERAL = 64;
let discord: ReturnType<typeof createFakeDiscord>;

beforeEach(() => {
	discord = createFakeDiscord();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function handle(interaction: any) {
	const start = discord.requests.length;
	await handleBotInteraction(interaction);
	const requests = discord.requests.slice(start).filter(request => request.method !== 'GET');
	return { data: requests[0].body.data, requests };
}

async function addReminder(changes: Partial<CreateReminder> = {}) {
	const reminder: CreateReminder = {
		_id: createId(), channelId: CHANNEL, guildId: GUILD, receiverIds: [ALICE], reminderContent: 'call mom',
		reminderDate: new Date(Date.now() + HOUR), sendInOriginalChannel: false, isComplete: false, ...changes,
	};
	await createReminder(reminder);
	return reminder;
}

const daily = (anchor: Date, until?: Date) => ({ unit: 'day', interval: 1, anchor, timezone: 'UTC', ...(until && { until }) }) as const;
const dmChannel = (userId: string) => `/channels/9${ userId.slice(1) }/messages`;
const sentTo = (path: string) => discord.requests.filter(request => request.path === path && request.method === 'POST').map(request => request.body);
const mentioning = (...ids: string[]) => ({ mentions: ids.map(id => ({ id, username: id, discriminator: '0' })) });

describe('end dates', () => {
	test('the last occurrence completes the reminder', async () => {
		const reminderDate = new Date(Date.now() - 1000);
		const { _id } = await addReminder({ reminderDate, recurrence: daily(new Date(reminderDate.getTime() - DAY), new Date(Date.now() + HOUR)) });
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))).toHaveLength(1);
		expect(await findReminderById(_id)).toMatchObject({ isComplete: true });
	});
});

describe('skipping', () => {
	test('moves to the next date once, only for the owner', async () => {
		const { _id, reminderDate } = await addReminder({ reminderDate: fullMinute(Date.now() + HOUR), recurrence: daily(fullMinute(Date.now() + HOUR)) });
		const id = `skip-next:${ _id }:${ reminderDate.getTime() }`;
		expect((await handle(discord.button(id, { userId: BOB }))).data.flags).toBe(EPHEMERAL);
		expect(customIds((await handle(discord.button(`refresh-reminder:${ _id }`))).data)).toContain('skip-next');

		await handle(discord.button(id));
		const { requests } = await handle(discord.button(id));
		expect(requests[1].body.content).toContain('outdated');
		expect((await findReminderById(_id))?.reminderDate.getTime()).toBe(reminderDate.getTime() + DAY);
	});

	test('the last occurrence can not be skipped', async () => {
		const reminderDate = new Date(Date.now() + HOUR);
		const { _id } = await addReminder({ reminderDate, recurrence: daily(reminderDate, new Date(reminderDate.getTime() + 1000)) });
		expect((await handle(discord.button(`skip-next:${ _id }:${ reminderDate.getTime() }`))).data.content).toContain('last time');
		expect(await findReminderById(_id)).toMatchObject({ reminderDate, isComplete: false });
	});
});

describe('done', () => {
	test('can be undone in DMs', async () => {
		const { _id } = await addReminder({ isComplete: true, completedAt: new Date() });
		const { requests } = await handle(discord.button(`undo-done:${ _id }`, { inDM: true }));
		expect(requests.map(request => request.method)).toEqual(['POST', 'POST', 'DELETE']);
		expect(requests[1].body.content).toContain('call mom');
		expect(customIds(requests[1].body)).toContain('delete-reminder');
		expect((await handle(discord.button(`undo-done:${ _id }`, { userId: BOB }))).data.flags).toBe(EPHEMERAL);
	});

	test('undo in a channel does not notify or reveal private reminders', async () => {
		const shared = await addReminder({ isComplete: true, sendInOriginalChannel: true, receiverIds: [ALICE, BOB] });
		const [, message] = (await handle(discord.button(`undo-done:${ shared._id }`))).requests;
		expect(message.body).toMatchObject({ flags: 1 << 12, allowed_mentions: { users: [ALICE, BOB], parse: [] } });

		const secret = await addReminder({ isComplete: true, isPrivate: true });
		expect(JSON.stringify((await handle(discord.button(`undo-done:${ secret._id }`))).requests)).not.toContain('call mom');
	});

	test('recent reminders are listed and can be snoozed or restored', async () => {
		const userId = createId();
		const done = await addReminder({ receiverIds: [userId], reminderContent: 'laundry', isComplete: true, completedAt: new Date(), reminderDate: new Date(Date.now() - HOUR) });
		const canceled = await addReminder({ receiverIds: [userId], isComplete: true, isCanceled: true, completedAt: new Date(Date.now() - 1000) });
		await addReminder({ receiverIds: [userId], reminderContent: 'still active' });

		const options = { userId, message: { flags: EPHEMERAL } };
		const list = getText((await handle(discord.button('list-recent', options))).data);
		expect(list.indexOf('laundry')).toBeLessThan(list.indexOf('call mom'));
		expect(list).not.toContain('still active');

		expect(customIds((await handle(discord.button(`open-recent:${ canceled._id }`, options))).data)).toContain('restore-reminder');
		const card = await handle(discord.button(`open-recent:${ done._id }`, options));
		expect(customIds(card.data)).toEqual(['snooze', 'snooze', 'snooze', 'snooze-custom', 'list-recent', 'list-page']);
		await handle(discord.button(`snooze:${ done._id }:10`, options));
		expect((await getAllUserReminders(userId)).map(reminder => reminder.reminderContent)).toContain('laundry');

		const foreign = await handle(discord.button(`open-recent:${ done._id }`, { userId: BOB }));
		expect(JSON.stringify(foreign.data)).not.toContain('laundry');
	});

	test('lists stay within the limits of discord', async () => {
		const userId = createId();
		const long = { receiverIds: [userId], reminderContent: 'x'.repeat(1000) };
		for (let i = 0; i < 10; i++) {
			await addReminder({ ...long, isComplete: true, completedAt: new Date() });
			await addReminder({ ...long, recurrence: daily(new Date(), new Date(Date.now() + 90 * DAY)) });
		}
		for (const { data } of [await handle(discord.button('list-recent', { userId })), await handle(discord.command('list-reminders', [], { userId })), await handle(discord.command('help', [], { userId }))]) {
			expect(getComponents(data).length).toBeLessThanOrEqual(40);
			expect(getText(data).length).toBeLessThanOrEqual(4000);
			const ids = getComponents(data).map(component => component.custom_id).filter(Boolean);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});
});

describe('snooze presets', () => {
	const save = (userId: string, first = '', second = '', third = '') => handle(discord.modal('snooze-presets-modal', { first, second, third }, { userId }));

	test('are used for messages to a single person', async () => {
		const userId = createId();
		expect((await save(userId, 'whenever')).data.content).toContain('🤔');
		await save(userId, 'Tomorrow at 9:30', 'tomorrow at 9:30', '2 hours');
		expect((await getUserSettings(userId))?.snoozePresets).toEqual(['tomorrow at 9:30', '2 hours']);

		const due = { reminderDate: new Date(Date.now() - 1000) };
		const { _id } = await addReminder({ ...due, receiverIds: [userId] });
		await addReminder({ ...due, receiverIds: [userId, BOB], sendInOriginalChannel: true });
		await sendReminders(discord.client);
		const [message] = sentTo(dmChannel(userId));
		expect(message.components[0].components.map((button: any) => button.label)).toEqual(['tomorrow at 9:30', '2 hours', 'Custom…', '✓ Done']);
		expect(sentTo(`/channels/${ CHANNEL }/messages`)[0].components[0].components[0].label).toBe('10 min');

		const snooze = discord.button(message.components[0].components[0].custom_id, { userId, inDM: true });
		await handle(snooze);
		const { reminderDate } = (await findReminderById(snooze.id))!;
		expect(reminderDate.toLocaleTimeString('en-GB', { timeZone: 'Europe/Vienna', timeStyle: 'short' })).toBe('09:30');
		expect(_id).not.toBe(snooze.id);

		await save(userId);
		expect((await getUserSettings(userId))?.snoozePresets).toEqual([]);
	});
});

describe('remind until done', () => {
	const untilDone = (changes: Partial<CreateReminder> = {}) => addReminder({ untilDone: true, reminderDate: new Date(Date.now() - 1000), ...changes });
	const wait = async () => {
		vi.setSystemTime(Date.now() + NAG_INTERVAL + 1000);
		await Promise.all([sendNags(discord.client), sendNags(discord.client)]);
	};

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
	});

	test('can be chosen when creating a reminder, or later', async () => {
		const interaction = discord.command('remindme', [{ name: 'reminder', type: 3, value: 'pills in 2 hours' }, { name: 'until-done', type: 5, value: true }]);
		expect(getText((await handle(interaction)).data)).toContain('until it\'s done');
		expect((await findReminderById(interaction.id))?.untilDone).toBe(true);
		expect((await handle(discord.button(`toggle-until-done:${ interaction.id }`, { userId: BOB }))).data.flags).toBe(EPHEMERAL);
		await handle(discord.button(`toggle-until-done:${ interaction.id }`));
		expect((await findReminderById(interaction.id))?.untilDone).toBe(false);
	});

	test('replaces the message until everyone is done', async () => {
		const { _id } = await untilDone({ receiverIds: [ALICE, BOB] });
		await sendReminders(discord.client);
		await sendNags(discord.client);
		expect(sentTo(dmChannel(ALICE))).toHaveLength(1);

		await wait();
		expect(sentTo(dmChannel(ALICE))).toHaveLength(2);
		expect(sentTo(dmChannel(ALICE))[1].content).toContain('Still open');
		expect(discord.requests.filter(request => request.method === 'DELETE')).toHaveLength(2);

		await handle(discord.button(`delete-reminder:${ _id }:until-done`, { inDM: true }));
		await wait();
		expect(sentTo(dmChannel(ALICE))).toHaveLength(2);
		expect(sentTo(dmChannel(BOB))).toHaveLength(3);
		await handle(discord.button(`delete-reminder:${ _id }:until-done`, { inDM: true, userId: BOB }));
		expect(await findReminderById(_id)).not.toHaveProperty('nag');

		await handle(discord.button(`undo-done:${ _id }`, { inDM: true }));
		expect((await findReminderById(_id))?.nag?.pending).toEqual([ALICE]);
	});

	test('in channels, others can stop it for themselves', async () => {
		const { _id } = await untilDone({ receiverIds: [ALICE, BOB], sendInOriginalChannel: true });
		await sendReminders(discord.client);
		const message = mentioning(ALICE, BOB);
		expect((await handle(discord.button(`delete-reminder:${ _id }:until-done`, { userId: BOB, message }))).data.content).toContain('Got it');
		await wait();
		const last = sentTo(`/channels/${ CHANNEL }/messages`).at(-1)!;
		expect(last.allowed_mentions.users).toEqual([ALICE]);
	});

	test('does not affect the next date of recurring reminders', async () => {
		const reminderDate = fullMinute(Date.now());
		const { _id } = await untilDone({ reminderDate, recurrence: daily(reminderDate) });
		await sendReminders(discord.client);
		await wait();
		const reminder = (await findReminderById(_id))!;
		expect(reminder).toMatchObject({ isComplete: false, reminderDate: new Date(reminderDate.getTime() + DAY), nag: { count: 1, dueAt: reminderDate } });
		expect(reminder).not.toHaveProperty('deliveredTo');
	});

	test('snoozing or canceling stops it, and it ends on its own', async () => {
		const snoozed = await untilDone();
		const canceled = await untilDone({ recurrence: daily(new Date(Date.now() - 1000)) });
		const ignored = await untilDone({ receiverIds: [BOB] });
		await sendReminders(discord.client);
		const snooze = discord.button(`snooze:${ snoozed._id }:1440`, { inDM: true });
		await handle(snooze);
		expect((await findReminderById(snooze.id))?.untilDone).toBe(true);
		await handle(discord.button(`cancel-reminder:${ canceled._id }`));
		for (const { _id } of [snoozed, canceled]) expect(await findReminderById(_id)).not.toHaveProperty('nag');

		const before = sentTo(dmChannel(BOB)).length;
		for (let i = 0; i < MAX_NAGS + 3; i++) await wait();
		expect(sentTo(dmChannel(BOB))).toHaveLength(before + MAX_NAGS);
		expect(await findReminderById(ignored._id)).not.toHaveProperty('nag');
	});
});

describe('help and welcome', () => {
	test('/help and "help" in DMs show the main features', async () => {
		const { data } = await handle(discord.command('help', []));
		for (const name of ['remindme', 'list-reminders', 'timezone', 'snooze-presets', 'daily-summary']) expect(getText(data)).toContain(`/${ name }`);

		const reply = vi.fn();
		await handleDM({ id: createId(), author: { id: ALICE }, content: 'Help!', client: discord.client, reply } as any);
		expect(reply).toHaveBeenCalledTimes(1);
	});

	test('the timezone is asked for once', async () => {
		const userId = createId();
		const create = () => handle(discord.command('remindme', [{ name: 'reminder', type: 3, value: 'x in 2 hours' }], { userId }));
		const [, welcome] = (await create()).requests;
		expect(customIds(welcome.body)).toEqual(['select-timezone']);
		expect((await create()).requests).toHaveLength(1);
		await handle(discord.select('select-timezone', 'Asia/Tokyo', { userId }));
		expect((await getUserSettings(userId))?.timezone).toBe('Asia/Tokyo');

		const experienced = createId();
		await updateUserSettings(experienced, { timezone: 'UTC' });
		expect((await handle(discord.command('remindme', [{ name: 'reminder', type: 3, value: 'x in 2 hours' }], { userId: experienced }))).requests).toHaveLength(1);
	});
});

describe('caching', () => {
	test('typing does not query the database again, but changes are visible immediately', async () => {
		const userId = createId();
		const search = async (value: string) => {
			const interaction = discord.autocomplete('show-reminder', { name: 'reminder', type: 3, value });
			interaction.user.id = userId;
			return (await handle(interaction)).data.choices;
		};
		const { _id } = await addReminder({ receiverIds: [userId] });
		expect(await search('')).toHaveLength(1);
		const find = vi.spyOn(Collection.prototype, 'find');
		const findOne = vi.spyOn(Collection.prototype, 'findOne');
		await search('c');
		await search('ca');
		await getGuildSettings(GUILD);
		await getGuildSettings(GUILD);
		expect(find).not.toHaveBeenCalled();
		expect(findOne.mock.calls.length).toBeLessThanOrEqual(1);

		await handle(discord.button(`cancel-reminder:${ _id }`, { userId }));
		expect(await search('')).toEqual([]);
	});

	test('failed queries are not remembered', async () => {
		const userId = createId();
		vi.spyOn(Collection.prototype, 'findOne').mockRejectedValueOnce(new Error('database is gone'));
		await expect(getUserSettings(userId)).rejects.toThrow('gone');
		expect(await getUserSettings(userId)).toBeNull();
	});
});
