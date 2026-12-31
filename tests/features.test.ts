import { Collection } from 'mongodb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_FEEDBACK_PER_DAY } from '../src/commands/feedback';
import { handleBotInteraction } from '../src/handlers/interaction';
import { parseReminder } from '../src/utils/time';
import { welcomeGuild } from '../src/guildEvents/welcomeGuild';
import { sendEarlyReminders } from '../src/intervalFunctions/sendEarly';
import { MAX_NAGS, NAG_INTERVAL, sendNags } from '../src/intervalFunctions/sendNags';
import { sendReminders } from '../src/intervalFunctions/sendReminders';
import { handleDM } from '../src/messageEvents/directMessage';
import { MAX_ACTIVE_REMINDERS, wikiLinks } from '../src/utils/constants';
import { addFeedback, countFeedback, createReminder, deleteOtherGuildSettings, findReminderById, getAllUserReminders, getGuildSettings, getUserbaseSize, getUserData, getUserSettings, updateGuildSettings, updateUserSettings } from '../src/utils/databaseAcces';
import { CreateReminder } from '../src/utils/DBTypes';
import { moveToTimezone } from '../src/utils/moveReminders';
import { ALICE, BOB, CHANNEL, createFakeDiscord, createId, customIds, getComponents, getText, GUILD, LOCKED_CHANNEL, MODERATOR_ROLE, NO_EMBED_CHANNEL, OTHER_CHANNEL, PRIVATE_THREAD, ROLE, THREAD_MODERATOR_ROLE } from './fakeDiscord';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
		expect(customIds((await handle(discord.button(`card-options:${ _id }:show`))).data)).toContain('skip-next');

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
		expect(message.components[0].components.map((button: any) => button.label)).toEqual(['✓ Done', 'Snooze tomorrow at 9:30', '2 hours', 'Custom…']);
		const [shared] = sentTo(`/channels/${ CHANNEL }/messages`);
		expect(customIds(shared)).toEqual(['delete-reminder', 'snooze-menu']);
		const menuId = shared.components[0].components[1].custom_id;
		const labels = async (id: string) => getComponents((await handle(discord.button(menuId, { userId: id }))).data).map(component => component.label).filter(Boolean);
		expect(await labels(userId)).toEqual(['tomorrow at 9:30', '2 hours', 'Custom…']);
		expect(await labels(BOB)).toEqual(['10 min', '1 hour', '1 day', 'Custom…']);
		const stranger = (await handle(discord.button(menuId, { userId: createId() }))).data;
		expect(stranger).toMatchObject({ flags: EPHEMERAL, content: expect.stringContaining('Only people') });

		const snooze = discord.button(message.components[0].components[1].custom_id, { userId, inDM: true });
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
		expect(sentTo(dmChannel(ALICE))[1].content).toBe('Still open: call mom');
		expect(sentTo(dmChannel(ALICE))[1].embeds[0].description).toContain('Was due');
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

	test('contains the next date, even if one was skipped', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const reminderDate = fullMinute(Date.now() - 60_000);
		const { _id } = await addReminder({ untilDone: true, reminderDate, recurrence: daily(reminderDate) });
		await sendReminders(discord.client);
		await handle(discord.button(`skip-next:${ _id }:${ reminderDate.getTime() + DAY }`));
		vi.setSystemTime(Date.now() + NAG_INTERVAL + 1000);
		await sendNags(discord.client);
		const { description } = sentTo(dmChannel(ALICE)).at(-1).embeds[0];
		expect(description).toContain(`Was due <t:${ reminderDate.getTime() / 1000 }`);
		expect(description).toContain(`next <t:${ (reminderDate.getTime() + 2 * DAY) / 1000 }`);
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

describe('changing the timezone', () => {
	const setTimezone = (userId: string, value: string) => handle(discord.command('timezone', [{ name: 'timezone', type: 3, value }], { userId }));
	const create = async (userId: string, value: string) => {
		const interaction = discord.command('remindme', [{ name: 'reminder', type: 3, value }], { userId });
		await handle(interaction);
		return interaction.id as string;
	};
	const clock = async (id: string, timeZone: string) => (await findReminderById(id))!.reminderDate.toLocaleTimeString('en-GB', { timeZone, timeStyle: 'short' });

	test('offers to move reminders, except for durations and shared ones', async () => {
		const userId = createId();
		const once = await create(userId, 'dentist in 3 days at 9am');
		const weekday = await create(userId, 'standup every weekday at 9:30 until 2050');
		const duration = await create(userId, 'stretch in 2 hours');
		const hourly = await create(userId, 'drink every 2 hours');
		const shared = await create(userId, 'raid in 3 days at 8pm');
		await handle(discord.button(`add-remindee:${ shared }`, { userId: BOB }));
		const dates = async (...ids: string[]) => Promise.all(ids.map(async id => (await findReminderById(id))!.reminderDate.getTime()));
		const unchanged = await dates(duration, hourly, shared);

		const { data } = await setTimezone(userId, 'America/New_York');
		expect(customIds(data)).toEqual(['move-reminders', 'open-settings']);
		expect(getComponents(data).find(component => component.custom_id).label).toBe('Move 2 reminders');
		expect(await clock(once, 'Europe/Vienna')).toBe('09:00');

		const moved = await handle(discord.button('move-reminders', { userId, message: { flags: EPHEMERAL } }));
		expect(getText(moved.data)).toContain('dentist');
		expect([await clock(once, 'America/New_York'), await clock(weekday, 'America/New_York')]).toEqual(['09:00', '09:30']);
		const { recurrence } = (await findReminderById(weekday))!;
		expect(recurrence).toMatchObject({ timezone: 'America/New_York', days: [1, 2, 3, 4, 5] });
		expect(recurrence!.until!.toISOString()).toBe('2050-01-01T04:59:59.999Z');
		expect(await dates(duration, hourly, shared)).toEqual(unchanged);

		expect(getText((await handle(discord.button('move-reminders', { userId }))).data)).toContain('nothing left');
		expect(customIds((await setTimezone(userId, 'America/New_York')).data)).toEqual(['open-settings']);
	});

	test('reminders that would be in the past are not moved', () => {
		const now = new Date('2026-12-25T12:00:00Z');
		const reminder: CreateReminder = {
			_id: '1', channelId: CHANNEL, receiverIds: [ALICE], reminderContent: 'x', reminderDate: new Date('2026-12-25T14:00:00Z'),
			timezone: 'UTC', sendInOriginalChannel: false, isComplete: false,
		};
		expect(moveToTimezone(reminder, 'Asia/Tokyo', now)).toBeUndefined();
		expect(moveToTimezone(reminder, 'America/New_York', now)?.reminderDate).toEqual(new Date('2026-12-25T19:00:00Z'));
		const recurring = { ...reminder, timezone: undefined, recurrence: daily(reminder.reminderDate) };
		expect(moveToTimezone(recurring, 'Asia/Tokyo', now)?.reminderDate).toEqual(new Date('2026-12-26T05:00:00Z'));
	});

	test('repeating reminders with their own timezone are not moved', () => {
		const now = new Date('2027-01-06T12:00:00Z');
		const move = (text: string) => moveToTimezone({
			_id: '1', channelId: CHANNEL, receiverIds: [ALICE], sendInOriginalChannel: false, isComplete: false, ...parseReminder(text, 'Europe/Vienna', now).reminder!,
		}, 'Asia/Tokyo', now);
		expect(move('standup every day at 9am EST')).toBeUndefined();
		expect(move('standup every day at 9am')?.recurrence?.timezone).toBe('Asia/Tokyo');
		expect(move('standup every day')?.recurrence?.timezone).toBe('Asia/Tokyo');
	});
});

describe('links to the wiki', () => {
	const linksOf = (message: any) => getComponents(message).map(component => component.url).filter(Boolean);

	test('a date that is not understood leads to an explanation, without losing the text', async () => {
		const create = async (value: string) => (await handle(discord.command('remindme', [{ name: 'reminder', type: 3, value }]))).data;
		const unknown = await create('buy eggs someday');
		expect(unknown.content).toContain('buy eggs someday');
		expect(linksOf(unknown)).toEqual([wikiLinks.dates]);
		expect(linksOf(await create('stretch every 2h45'))).toEqual([wikiLinks.repeating]);
		expect((await create('x'.repeat(1000))).content.length).toBeLessThanOrEqual(2000);
	});

	test('are available without a reminder, and next to the options of a reminder', async () => {
		const userId = createId();
		for (const name of ['help', 'list-reminders']) expect(linksOf((await handle(discord.command(name, [], { userId }))).data)).toEqual([wikiLinks.home]);
		const { _id } = await addReminder();
		expect(linksOf((await handle(discord.button(`card-options:${ _id }:show`))).data)).toEqual([wikiLinks.options]);
	});
});

describe('moderation', () => {
	const permissions = String((1n << 10n) | (1n << 11n) | (1n << 13n));
	const MODERATOR = '200000000000000005';
	const asModerator = { userId: MODERATOR, permissions };
	const repeating = (changes: Partial<CreateReminder> = {}) => addReminder({ sendInOriginalChannel: true, recurrence: daily(new Date()), ...changes });

	test('moderators can cancel reminders in their channel, after confirming it', async () => {
		const { _id } = await repeating({ receiverIds: [ALICE, BOB] });
		for (const action of ['cancel-reminder', 'manage-reminder']) {
			const { data } = await handle(discord.button(`${ action }:${ _id }`, asModerator));
			expect(getText(data)).toContain('for everyone?');
			expect(customIds(data)).toEqual(['moderate-reminder']);
		}
		expect((await findReminderById(_id))?.isComplete).toBe(false);

		const { requests } = await handle(discord.button(`moderate-reminder:${ _id }:123`, asModerator));
		expect(await findReminderById(_id)).toMatchObject({ isComplete: true, isCanceled: true, isModerated: true });
		expect(requests.find(request => request.path === dmChannel(ALICE))?.body.content).toContain('canceled by a moderator');
		const card = requests.find(request => request.method === 'PATCH' && request.path.endsWith('/messages/123'))?.body;
		expect(getText(card)).toContain('Canceled by a moderator');
		expect(customIds(card)).toEqual([]);

		await handle(discord.button(`restore-reminder:${ _id }`));
		expect((await findReminderById(_id))?.isComplete).toBe(true);
		const snooze = discord.button(`snooze:${ _id }:60`);
		await handle(snooze);
		expect((await findReminderById(snooze.id))?.sendInOriginalChannel).toBe(false);
	});

	test('nobody else can', async () => {
		const { _id } = await repeating();
		const viaDM = await repeating({ sendInOriginalChannel: false });
		const elsewhere = await repeating({ channelId: LOCKED_CHANNEL });
		const attempts: [string, object][] = [
			[_id, { userId: BOB }],
			[_id, { ...asModerator, external: 'guild' }],
			[_id, { ...asModerator, inDM: true }],
			[viaDM._id, asModerator],
			[elsewhere._id, asModerator],
		];
		for (const [id, context] of attempts) {
			for (const action of ['cancel-reminder', 'manage-reminder', 'moderate-reminder']) {
				const { data } = await handle(discord.button(`${ action }:${ id }`, context));
				expect(data.flags).toBe(EPHEMERAL);
				expect(JSON.stringify(data)).not.toContain('call mom');
			}
			expect((await findReminderById(id))?.isComplete).toBe(false);
		}
	});

	test('works from another channel, using the permissions of the channel it is sent in', async () => {
		// alice owns the server
		const { _id } = await repeating({ receiverIds: [BOB], channelId: LOCKED_CHANNEL });
		await handle(discord.button(`moderate-reminder:${ _id }`));
		expect((await findReminderById(_id))?.isModerated).toBe(true);
	});

	test('stops reminders that are repeated until they are done', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const { _id } = await addReminder({ sendInOriginalChannel: true, untilDone: true, reminderDate: new Date(Date.now() - 1000) });
		await sendReminders(discord.client);
		const { data } = await handle(discord.button(`delete-reminder:${ _id }:until-done`, { ...asModerator, message: mentioning(ALICE) }));
		expect(customIds(data)).toEqual(['moderate-reminder']);
		await handle(discord.button(`moderate-reminder:${ _id }`, asModerator));
		await handle(discord.button(`undo-done:${ _id }`));
		expect((await findReminderById(_id))?.nag).toBeUndefined();

		const before = sentTo(`/channels/${ CHANNEL }/messages`).length;
		vi.setSystemTime(Date.now() + NAG_INTERVAL + 1000);
		await sendNags(discord.client);
		expect(sentTo(`/channels/${ CHANNEL }/messages`)).toHaveLength(before);
	});
});

describe('moderators who take part', () => {
	const MODERATOR = '200000000000000005';
	const asModerator = { userId: MODERATOR, permissions: String((1n << 10n) | (1n << 11n) | (1n << 13n)) };

	test('can still cancel for everyone', async () => {
		const { _id } = await addReminder({ receiverIds: [ALICE, MODERATOR, BOB], sendInOriginalChannel: true, recurrence: daily(new Date()) });
		const message = mentioning(ALICE, MODERATOR, BOB);
		for (const id of [`delete-reminder:${ _id }`, `delete-reminder:${ _id }:until-done`, `manage-reminder:${ _id }`]) {
			expect(customIds((await handle(discord.button(id, { ...asModerator, message }))).data)).toContain('moderate-reminder');
			expect(customIds((await handle(discord.button(id, { userId: BOB, message }))).data)).not.toContain('moderate-reminder');
		}
		await handle(discord.button(`moderate-reminder:${ _id }`, asModerator));
		expect((await findReminderById(_id))?.isModerated).toBe(true);
	});
});

describe('limit of active reminders', () => {
	test('also applies to restored reminders', async () => {
		const userId = createId();
		const canceled = await addReminder({ receiverIds: [userId], isComplete: true, isCanceled: true, completedAt: new Date() });
		const active = await Promise.all(Array.from({ length: MAX_ACTIVE_REMINDERS }, () => addReminder({ receiverIds: [userId] })));
		const restore = () => handle(discord.button(`restore-reminder:${ canceled._id }`, { userId }));
		expect((await restore()).data.content).toContain('limit');
		expect((await findReminderById(canceled._id))?.isComplete).toBe(true);
		await handle(discord.button(`cancel-reminder:${ active[0]._id }`, { userId }));
		await restore();
		expect((await findReminderById(canceled._id))?.isComplete).toBe(false);
	});
});

describe('stop mentioning me', () => {
	const channelPath = `/channels/${ CHANNEL }/messages`;
	const addDue = (changes: Partial<CreateReminder> = {}) => {
		const reminderDate = new Date(Date.now() - 1000);
		return addReminder({ reminderDate, sendInOriginalChannel: true, recurrence: daily(reminderDate), mention: BOB, ...changes });
	};
	const press = async (id: string, userId: string) => (await handle(discord.button(`stop-mention:${ id }`, { userId }))).data;

	test('is only shown for mentioned users of repeating reminders', async () => {
		const isShown = async (changes: Partial<CreateReminder>) => {
			await addDue(changes);
			await sendReminders(discord.client);
			return customIds(sentTo(channelPath).at(-1)).includes('stop-mention');
		};
		expect(await isShown({})).toBe(true);
		expect(await isShown({ recurrence: undefined })).toBe(false);
		expect(await isShown({ mention: undefined })).toBe(false);
		expect(await isShown({ mention: ROLE })).toBe(false);
		expect(await isShown({ mention: GUILD })).toBe(false);
		expect(await isShown({ receiverIds: [ALICE, BOB] })).toBe(false);
	});

	test('only the mentioned user can use it, the reminder continues without them', async () => {
		const { _id } = await addDue();
		for (const userId of [ALICE, createId()]) {
			await press(_id, userId);
			expect((await findReminderById(_id))?.mention).toBe(BOB);
		}
		const data = await press(_id, BOB);
		expect(data).toMatchObject({ flags: EPHEMERAL });
		expect(data.content).toContain('won\'t be mentioned');
		expect((await press(_id, BOB)).content).toContain('Nobody else');

		await sendReminders(discord.client);
		expect(sentTo(channelPath).at(-1).allowed_mentions.users).toEqual([ALICE]);
		expect(await findReminderById(_id)).toMatchObject({ isComplete: false, receiverIds: [ALICE] });
	});

	test('explains how to leave to those who joined', async () => {
		const { _id } = await addDue({ receiverIds: [ALICE, BOB] });
		expect((await press(_id, BOB)).content).toContain('/list-reminders');
		expect((await press(createId(), BOB)).content).toContain('isn\'t active');

		await handle(discord.button(`cancel-reminder:${ _id }`, { userId: BOB }));
		const left = await findReminderById(_id);
		expect(left?.receiverIds).toEqual([ALICE]);
		expect(left).not.toHaveProperty('mention');
		await sendReminders(discord.client);
		expect(sentTo(channelPath).at(-1).allowed_mentions.users).toEqual([ALICE]);
	});

	test('the message can still be snoozed afterwards, without replacing it', async () => {
		const { _id } = await addDue();
		await press(_id, BOB);
		const delivered = { userId: BOB, message: mentioning(ALICE, BOB) };
		expect(customIds((await handle(discord.button(`snooze-menu:${ _id }`, delivered))).data)).toContain('snooze');

		const snooze = discord.button(`snooze:${ _id }:60`, delivered);
		const { data, requests } = await handle(snooze);
		// 4 = new message, 7 = update
		expect(requests[0].body.type).toBe(4);
		expect(data.flags & EPHEMERAL).toBe(EPHEMERAL);
		expect((await findReminderById(snooze.id))?.receiverIds).toEqual([BOB]);

		const fromMenu = discord.button(`snooze:${ _id }:60`, { userId: BOB, message: { flags: EPHEMERAL } });
		await handle(fromMenu);
		expect((await findReminderById(fromMenu.id))?.receiverIds).toEqual([BOB]);

		const fromModal = discord.modal(`snooze-modal:${ _id }`, { when: 'in 2 hours' }, delivered);
		await handle(fromModal);
		expect((await findReminderById(fromModal.id))?.receiverIds).toEqual([BOB]);

		const stranger = discord.button(`snooze:${ _id }:60`, { userId: createId(), message: mentioning(ALICE, BOB) });
		expect((await handle(stranger)).data.content).toContain('Only people who were reminded');
	});
});

test('settings of servers without the bot are deleted', async () => {
	const left = createId();
	await updateGuildSettings(GUILD, { reminderChannelId: CHANNEL });
	await updateGuildSettings(left, { reminderChannelId: OTHER_CHANNEL });
	await getGuildSettings(left);
	await deleteOtherGuildSettings([GUILD]);
	expect(await getGuildSettings(left)).toEqual({ _id: left });
	expect((await getGuildSettings(GUILD)).reminderChannelId).toBe(CHANNEL);
	await updateGuildSettings(GUILD, { reminderChannelId: undefined });
});

test('everyone who creates a reminder is counted once', async () => {
	const userId = createId();
	const users = await getUserbaseSize();
	for (let i = 0; i < 2; i++) await handle(discord.command('remindme', [{ name: 'reminder', type: 3, value: 'call mom in 2 hours' }], { userId }));
	expect(await getUserbaseSize()).toBe(users + 1);
});

test('people without settings are counted by their reminders, without saving anything else', async () => {
	const userId = createId();
	const users = await getUserbaseSize();
	const { _id } = await addReminder({ mention: userId, sendInOriginalChannel: true });
	const before = await getUserbaseSize();
	await handle(discord.button(`snooze:${ _id }:60`, { userId }));
	expect(await getUserbaseSize()).toBe(before + 1);
	expect(before).toBeGreaterThanOrEqual(users);
	expect(await getUserSettings(userId)).toBeNull();
});

describe('/privacy', () => {
	test('shared reminders are handed over and mentions are removed, without telling anyone', async () => {
		const userId = createId();
		const shared = await addReminder({ receiverIds: [userId, BOB, ALICE], mention: userId });
		const canceled = await addReminder({ receiverIds: [userId, BOB], isComplete: true, isCanceled: true, completedAt: new Date() });
		const mentioned = await addReminder({ receiverIds: [ALICE], sendInOriginalChannel: true, mention: userId });
		expect(await getUserData(userId)).toMatchObject({ reminders: 2, shared: 1, joined: 1 });
		const text = getText((await handle(discord.button('delete-data:ask', { userId }))).data);
		expect(text).toContain('1 reminder you share');
		expect(text).toContain('1 reminder of others');

		const { requests } = await handle(discord.button('delete-data:confirm', { userId }));
		expect(requests).toHaveLength(1);
		expect(await findReminderById(shared._id)).toMatchObject({ receiverIds: [BOB, ALICE], isComplete: false });
		expect(await findReminderById(canceled._id)).toBeNull();
		for (const { _id } of [shared, mentioned]) expect(JSON.stringify(await findReminderById(_id))).not.toContain(userId);

		await handle(discord.button(`cancel-reminder:${ shared._id }`, { userId: BOB }));
		expect((await findReminderById(shared._id))?.isCanceled).toBe(true);
	});

	test('the bot can be used again afterwards', async () => {
		const userId = createId();
		const create = () => handle(discord.command('remindme', [{ name: 'reminder', type: 3, value: 'call mom in 2 hours' }], { userId }));
		await create();
		await handle(discord.button('delete-data:confirm', { userId }));
		expect(await getAllUserReminders(userId)).toEqual([]);
		await create();
		expect(await getAllUserReminders(userId)).toHaveLength(1);
	});

	test('does not reset the feedback limit', async () => {
		const userId = createId();
		const send = async () => (await handle(discord.command('feedback', [{ name: 'message', type: 3, value: 'more cats' }], { userId }))).data.content;
		for (let i = 0; i < MAX_FEEDBACK_PER_DAY; i++) {
			expect(await send()).toContain('Thank you');
			await handle(discord.button('delete-data:confirm', { userId }));
		}
		expect(await send()).toContain('limit');
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(Date.now() + DAY + 1000);
		expect(await send()).toContain('Thank you');
	});


	test('shows what is stored and deletes it after confirming, without affecting others', async () => {
		const userId = createId();
		const own = await addReminder({ receiverIds: [userId] });
		const done = await addReminder({ receiverIds: [userId], isComplete: true, completedAt: new Date() });
		const nag = { nextAt: new Date(Date.now() + HOUR), dueAt: new Date(), count: 0, pending: [BOB, userId], messages: { [BOB]: { channelId: '1', messageId: '1' }, [userId]: { channelId: '2', messageId: '2' } } };
		const joined = await addReminder({ receiverIds: [BOB, userId], deliveredTo: [BOB, userId], nag });
		const unrelated = await addReminder({ receiverIds: [BOB] });
		await updateUserSettings(userId, { timezone: 'Asia/Tokyo', snoozePresets: ['tonight'] });
		await addFeedback({ _id: createId(), userId, text: 'more cats', createdAt: new Date() });
		const users = await getUserbaseSize();

		const { data } = await handle(discord.command('privacy', [], { userId }));
		expect(data.flags).toBe(EPHEMERAL | (1 << 15));
		for (const text of ['2 reminders', '1 reminder of others', 'Asia/Tokyo', 'tonight', '1 message']) expect(getText(data)).toContain(text);

		const confirm = (await handle(discord.button('delete-data:ask', { userId }))).data;
		expect(customIds(confirm)).toEqual(['delete-data', 'open-privacy']);
		expect(await getUserData(userId)).toMatchObject({ reminders: 2, joined: 1, feedback: 1 });

		await handle(discord.button('delete-data:confirm', { userId }));
		expect(await getUserData(userId)).toEqual({ reminders: 0, shared: 0, joined: 0, feedback: 0, settings: null });
		for (const { _id } of [own, done]) expect(await findReminderById(_id)).toBeNull();
		expect(await getUserbaseSize()).toBe(users - 1);
		expect(JSON.stringify(await findReminderById(joined._id))).not.toContain(userId);
		expect(await findReminderById(joined._id)).toMatchObject({ receiverIds: [BOB], deliveredTo: [BOB], nag: { pending: [BOB] } });
		expect(await findReminderById(unrelated._id)).toEqual(unrelated);

		const empty = getText((await handle(discord.command('privacy', [], { userId }))).data);
		expect(empty).not.toMatch(/reminders?\b.*(?:others|7 days)/);
	});
});

describe('/feedback', () => {
	test('is saved, up to a limit per day', async () => {
		const userId = createId();
		const send = () => handle(discord.command('feedback', [{ name: 'message', type: 3, value: ' more cats ' }], { userId }));
		for (let i = 0; i < MAX_FEEDBACK_PER_DAY; i++) expect((await send()).data.content).toContain('Thank you');
		expect(await countFeedback(userId, new Date(0))).toBe(MAX_FEEDBACK_PER_DAY);

		const { content, flags } = (await send()).data;
		expect(content).toContain('limit');
		expect(content).toContain('more cats');
		expect(flags).toBe(EPHEMERAL);
		expect((await handle(discord.button('open-feedback', { userId }))).data.content).toContain('limit');
		expect(await countFeedback(userId, new Date(0))).toBe(MAX_FEEDBACK_PER_DAY);
	});

	test('can also be written in a form', async () => {
		const userId = createId();
		expect(customIds((await handle(discord.command('help', [], { userId }))).data)).toContain('open-feedback');
		const { data } = await handle(discord.button('open-feedback', { userId }));
		expect((await handle(discord.modal(data.custom_id, { feedback: 'more cats' }, { userId }))).data.content).toContain('Thank you');
		expect(await countFeedback(userId, new Date(0))).toBe(1);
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

describe('early reminders', () => {
	const MINUTE = 60_000;
	const early = (changes: Partial<CreateReminder> = {}) => addReminder({ reminderDate: new Date(Date.now() + HOUR - 1000), earlyMinutes: 60, ...changes });

	test('are sent once, in addition to the reminder', async () => {
		const { _id, reminderDate } = await early();
		await sendEarlyReminders(discord.client);
		await sendEarlyReminders(discord.client);
		const messages = sentTo(dmChannel(ALICE));
		expect(messages).toHaveLength(1);
		expect(messages[0].content).toContain('Due in 1 hour: call mom');
		expect(customIds(messages[0])).toEqual(['manage-reminder']);
		expect(await findReminderById(_id)).toMatchObject({ isComplete: false, reminderDate });
	});

	test('are not sent too soon, too late or if canceled', async () => {
		await early({ reminderDate: new Date(Date.now() + HOUR + MINUTE) });
		await early({ reminderDate: new Date(Date.now() + HOUR - 10 * MINUTE) });
		await early({ isComplete: true, isCanceled: true });
		await sendEarlyReminders(discord.client);
		expect(discord.requests).toHaveLength(0);
	});

	test('are sent again for the next date', async () => {
		const { _id } = await early();
		await sendEarlyReminders(discord.client);
		await handle(discord.modal(`edit-reminder-modal:${ _id }`, { content: 'call mom', when: `<t:${ Math.floor((Date.now() + HOUR) / 1000) }>`, repeat: '' }, { message: {} }));
		await sendEarlyReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))).toHaveLength(2);
	});

	test('are tried again if sending fails, but only for those who did not get it', async () => {
		const { _id } = await early({ receiverIds: [ALICE, BOB] });
		discord.state.fail = ({ path }) => path === dmChannel(BOB) ? 500 : undefined;
		await sendEarlyReminders(discord.client);
		discord.state.fail = undefined;
		await sendEarlyReminders(discord.client);
		await sendEarlyReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))).toHaveLength(1);
		expect(sentTo(dmChannel(BOB))).toHaveLength(2);
		expect(await findReminderById(_id)).toMatchObject({ isComplete: false, earlySentFor: expect.any(Date) });
	});

	test('fit into a message without embeds', async () => {
		const receiverIds = Array.from({ length: 50 }, createId);
		await early({ reminderDate: new Date(Date.now() + DAY - 60_000), earlyMinutes: 24 * 60, reminderContent: 'x'.repeat(1000), receiverIds, sendInOriginalChannel: true, channelId: NO_EMBED_CHANNEL });
		await sendEarlyReminders(discord.client);
		const [{ content }] = sentTo(`/channels/${ NO_EMBED_CHANNEL }/messages`);
		expect(content).toContain('Due in 23 hours 59 minutes: x');
		expect(content.length).toBeLessThanOrEqual(2000);
	});

	test('have to fit between repetitions', async () => {
		const create = async (text: string, minutes: number) => {
			const interaction = discord.command('remindme', [{ name: 'reminder', type: 3, value: text }, { name: 'remind-early', type: 4, value: minutes }]);
			const { data } = await handle(interaction);
			return { data, reminder: await findReminderById(interaction.id) };
		};
		for (const [text, minutes] of [['x every day at 9am', 7 * 1440], ['x every hour', 1440], ['x every day at 9am and 9pm', 1440]] as const) {
			const { data, reminder } = await create(text, minutes);
			expect(data.content, text).toContain('too often');
			expect(reminder).toBeNull();
		}
		for (const [text, minutes] of [['x every weekday at 9am', 1440], ['x every monday', 7 * 1440]] as const) {
			expect((await create(text, minutes)).reminder, text).toMatchObject({ earlyMinutes: minutes });
		}
	});

	test('are removed with a message if they do not fit after editing', async () => {
		const edit = (id: string, when: string, repeat = '') => handle(discord.modal(`edit-reminder-modal:${ id }`, { content: 'call mom', when, repeat }, { message: {} }));
		const reminderDate = new Date(Date.now() + 3 * DAY);
		const moved = await addReminder({ reminderDate, earlyMinutes: 1440 });
		const { data, requests } = await edit(moved._id, 'in 2 hours');
		expect(getText(data)).not.toContain('Also reminds');
		expect(requests[1].body.content).toContain('1 day before was removed');
		expect(await findReminderById(moved._id)).not.toHaveProperty('earlyMinutes');

		const kept = await addReminder({ reminderDate, earlyMinutes: 1440 });
		expect((await edit(kept._id, 'in 2 days')).requests).toHaveLength(1);
		expect(await findReminderById(kept._id)).toMatchObject({ earlyMinutes: 1440 });
		await edit(kept._id, 'in 2 days', 'every hour');
		expect(await findReminderById(kept._id)).not.toHaveProperty('earlyMinutes');
	});

	test('can be chosen when creating a reminder, or later', async () => {
		const create = async (text: string) => {
			const interaction = discord.command('remindme', [{ name: 'reminder', type: 3, value: text }, { name: 'remind-early', type: 4, value: 60 }]);
			const { data } = await handle(interaction);
			return { data, reminder: await findReminderById(interaction.id) };
		};
		const created = await create('x in 2 hours');
		expect(created.reminder).toMatchObject({ earlyMinutes: 60 });
		expect(getText(created.data)).toContain('Also reminds 1 hour before');
		expect((await create('x in 20 minutes')).reminder).toBeNull();

		const { _id } = await addReminder();
		const select = (value: string, userId = ALICE) => handle(discord.select(`select-early:${ _id }`, value, { userId }));
		expect((await select('10', BOB)).data.flags).toBe(EPHEMERAL);
		expect((await select('1440')).data.content).toContain('too soon');
		await select('10');
		expect(await findReminderById(_id)).toMatchObject({ earlyMinutes: 10 });
		await select('0');
		expect(await findReminderById(_id)).not.toHaveProperty('earlyMinutes');
	});
});

describe('/settings', () => {
	const open = (userId: string) => handle(discord.command('settings', [], { userId }));
	const submit = (userId: string, id: string, values: Record<string, string>) => handle(discord.modal(id, values, { userId, message: { flags: EPHEMERAL } }));

	test('defaults apply to new reminders, unless chosen otherwise', async () => {
		const userId = createId();
		expect(customIds((await open(userId)).data)).toEqual([...Array(3).fill('edit-setting'), ...Array(3).fill('toggle-setting')]);
		for (const key of ['isPrivateByDefault', 'isUntilDoneByDefault']) await handle(discord.button(`toggle-setting:${ key }:on`, { userId }));

		const create = async (...options: object[]) => {
			const interaction = discord.command('remindme', [{ name: 'reminder', type: 3, value: 'x in 2 hours' }, ...options], { userId });
			await handle(interaction);
			return findReminderById(interaction.id);
		};
		expect(await create()).toMatchObject({ isPrivate: true, untilDone: true });
		expect(await create({ name: 'private', type: 5, value: false }, { name: 'until-done', type: 5, value: false })).not.toMatchObject({ isPrivate: true });
		expect(await create({ name: 'send-to', type: 3, value: 'channel' })).toMatchObject({ sendInOriginalChannel: true });
	});

	test('the clock follows the timezone until it is changed', async () => {
		const userId = createId();
		const { _id } = await addReminder({ receiverIds: [userId] });
		const edit = async () => (await handle(discord.button(`edit-reminder:${ _id }`, { userId }))).data.components[1].component.value;
		expect(await edit()).not.toMatch(/[ap]m$/);
		await updateUserSettings(userId, { timezone: 'America/New_York' });
		expect(await edit()).toMatch(/[ap]m$/);
		await handle(discord.button('toggle-setting:is12Hour:off', { userId }));
		expect(await edit()).not.toMatch(/[ap]m$/);
	});

	test('timezone, summary and snooze buttons can be changed', async () => {
		const userId = createId();
		for (const setting of ['timezone', 'snooze', 'summary']) expect((await handle(discord.button(`edit-setting:${ setting }`, { userId }))).requests[0].body.type).toBe(9);

		expect(customIds((await submit(userId, 'timezone-modal', { timezone: 'usa' })).data)).toEqual(['select-timezone', 'open-settings']);
		expect((await submit(userId, 'timezone-modal', { timezone: 'middle earth' })).data.content).toContain('❌');
		await submit(userId, 'timezone-modal', { timezone: 'austin' });
		await updateUserSettings(userId, { canReceiveDMs: true });
		expect((await submit(userId, 'summary-modal', { summary: 'whenever' })).data.flags).toBe(EPHEMERAL);
		expect(getText((await submit(userId, 'summary-modal', { summary: '7:30' })).data)).toContain('Every day at 7:30 am');
		expect(getText((await submit(userId, 'snooze-presets-modal', { first: '5 min', second: '', third: '' })).data)).toContain('5 min');
		expect(await getUserSettings(userId)).toMatchObject({ timezone: 'America/Chicago', summary: { hour: 7, minute: 30 }, snoozePresets: ['5 min'] });

		await submit(userId, 'summary-modal', { summary: '' });
		expect(await getUserSettings(userId)).not.toHaveProperty('summary');
	});
});

describe('/server-reminders', () => {
	test('only shows reminders in moderated channels, which can be canceled', async () => {
		const reminderContent = createId();
		const { _id } = await addReminder({ reminderContent, reminderDate: new Date(Date.now() + 1000), channelId: OTHER_CHANNEL, receiverIds: [BOB], sendInOriginalChannel: true });
		await addReminder({ reminderContent: 'secret', reminderDate: new Date(Date.now() + 1000), receiverIds: [BOB] });
		const list = async (userId?: string) => getText((await handle(discord.command('server-reminders', [], { userId }))).data);
		expect(await list()).toContain(reminderContent);
		expect(await list()).not.toContain('secret');
		expect(await list(BOB)).toContain('Nothing coming up');

		expect((await handle(discord.button(`offer-moderation:${ _id }`, { userId: BOB }))).data.content).toContain('not allowed');
		const { data } = await handle(discord.button(`offer-moderation:${ _id }`));
		expect(customIds(data)).toEqual(['moderate-reminder']);
		await handle(discord.button(`moderate-reminder:${ _id }`));
		expect(await findReminderById(_id)).toMatchObject({ isCanceled: true, isModerated: true });
		expect(getText((await handle(discord.button('server-page:1:refresh'))).data)).not.toContain(reminderContent);
	});
});

describe('private threads', () => {
	test('are only shown to moderators who can see them', async () => {
		const reminderContent = createId();
		const { _id } = await addReminder({ reminderContent, reminderDate: new Date(Date.now() + 1000), channelId: PRIVATE_THREAD, receiverIds: [ALICE], sendInOriginalChannel: true });
		const list = async (role: string) => getText((await handle(discord.command('server-reminders', [], { userId: BOB, roles: [role] }))).data);
		expect(await list(MODERATOR_ROLE)).not.toContain(reminderContent);
		expect(await list(THREAD_MODERATOR_ROLE)).toContain(reminderContent);

		const offer = async (role: string) => JSON.stringify((await handle(discord.button(`offer-moderation:${ _id }`, { userId: BOB, roles: [role] }))).data);
		expect(await offer(MODERATOR_ROLE)).not.toContain(reminderContent);
		expect(await offer(THREAD_MODERATOR_ROLE)).toContain(reminderContent);
	});
});

describe('new servers', () => {
	test('get a short message, if there is a channel for it', async () => {
		const guild = discord.client.guilds.cache.get(GUILD)!;
		await welcomeGuild(guild);
		guild.systemChannelId = LOCKED_CHANNEL;
		await welcomeGuild(guild);
		expect(discord.requests).toHaveLength(0);

		guild.systemChannelId = CHANNEL;
		await welcomeGuild(guild);
		expect(getText(sentTo(`/channels/${ CHANNEL }/messages`)[0])).toContain('/remindme');
	});
});
