import { Collection } from 'mongodb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { sendSummaries } from '../src/intervalFunctions/sendSummaries';
import { sendReminders } from '../src/intervalFunctions/sendReminders';
import { cancelAsModerator, createReminder, disableSummary, findReminderById, getUserSettings, setReminderDone, updateReminder, updateUserSettings } from '../src/utils/databaseAcces';
import { CreateReminder } from '../src/utils/DBTypes';
import { ALICE, BOB, CHANNEL, createFakeDiscord, createId, GUILD, NO_EMBED_CHANNEL, OTHER_CHANNEL, ROLE } from './fakeDiscord';

let discord: ReturnType<typeof createFakeDiscord>;

beforeEach(() => {
	discord = createFakeDiscord();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function addDueReminder(changes: Partial<CreateReminder> = {}) {
	const reminder: CreateReminder = {
		_id: createId(), channelId: CHANNEL, guildId: GUILD, receiverIds: [ALICE], reminderContent: 'call mom',
		reminderDate: new Date(Date.now() - 1000), sendInOriginalChannel: false, isComplete: false, ...changes,
	};
	await createReminder(reminder);
	return reminder._id;
}

const dmChannel = (userId: string) => `/channels/9${ userId.slice(1) }/messages`;
const sentTo = (path: string) => discord.requests.filter(request => request.path === path).map(request => request.body);
const isDone = async (id: string) => (await findReminderById(id))?.isComplete;

describe('sending reminders', () => {
	test('sends DMs exactly once', async () => {
		const id = await addDueReminder({ receiverIds: [ALICE, BOB] });
		await Promise.all([sendReminders(discord.client), sendReminders(discord.client)]);
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))).toHaveLength(1);
		expect(sentTo(dmChannel(BOB))).toHaveLength(1);
		expect(await isDone(id)).toBe(true);
	});

	test('only pings receivers, no matter what the text contains', async () => {
		await addDueReminder({ sendInOriginalChannel: true, reminderContent: '@everyone look' });
		await sendReminders(discord.client);
		const [message] = sentTo(`/channels/${ CHANNEL }/messages`);
		expect(message.allowed_mentions).toMatchObject({ users: [ALICE], roles: [], parse: [] });
		expect(message.components[0].components).toHaveLength(5);
	});

	test('contains a short text for notifications and a card with everything else', async () => {
		await addDueReminder();
		await sendReminders(discord.client);
		const [simple] = sentTo(dmChannel(ALICE));
		expect(simple.content).toBe('Reminder: call mom');
		expect(simple.embeds[0].description).toMatch(/^# ⏰ call mom\n📅 Due <t:\d+:f>$/);
		expect(simple.components[0].components.map((button: any) => button.label)).toEqual(['✓ Done', 'Snooze 10 min', '1 hour', '1 day', 'Custom…']);

		const long = 'x'.repeat(1000);
		const receiverIds = Array.from({ length: 50 }, createId);
		await addDueReminder({ sendInOriginalChannel: true, receiverIds, reminderContent: long, messageUrl: 'https://discord.com/channels/1/2/3' });
		await sendReminders(discord.client);
		const [message] = sentTo(`/channels/${ CHANNEL }/messages`);
		expect(message.content.length).toBeLessThanOrEqual(2000);
		expect(message.content).not.toContain(long);
		expect(message.content).toContain(`<@${ receiverIds.at(-1) }>`);
		expect(message.embeds[0].description).toContain(long);
		expect(message.embeds[0].description).toContain('Jump to message');
	});

	test('the full text is sent without the permission to embed links', async () => {
		const receiverIds = Array.from({ length: 50 }, createId);
		await addDueReminder({ sendInOriginalChannel: true, channelId: NO_EMBED_CHANNEL, reminderContent: 'y'.repeat(400) });
		await addDueReminder({ sendInOriginalChannel: true, channelId: NO_EMBED_CHANNEL, reminderContent: 'x'.repeat(1000), receiverIds });
		await sendReminders(discord.client);
		const messages = sentTo(`/channels/${ NO_EMBED_CHANNEL }/messages`);
		const [short, long] = ['y', 'x'].map(letter => messages.find(message => message.content.includes(letter.repeat(10))));
		expect(short.content).toContain('y'.repeat(400));
		expect(short.content).toContain('📅 Due');
		expect(short.embeds).toEqual([]);
		expect(long.content.length).toBeLessThanOrEqual(2000);
		expect(long.content).toContain(`<@${ receiverIds.at(-1) }>`);
	});

	test('reminders canceled while being sent stay canceled', async () => {
		const id = await addDueReminder({ sendInOriginalChannel: true, untilDone: true });
		const reminder = await findReminderById(id);
		await cancelAsModerator(id, CHANNEL);
		await setReminderDone(reminder!, { nextAt: new Date(), dueAt: new Date(), count: 0, pending: [ALICE], messages: {} });
		expect(await findReminderById(id)).toMatchObject({ isCanceled: true, isModerated: true });
		expect((await findReminderById(id))?.nag).toBeUndefined();
	});

	test('reminders that are late say so, with the exact date', async () => {
		const reminderDate = new Date(Date.now() - 3_600_000);
		await addDueReminder({ reminderDate });
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))[0].embeds[0].description).toContain(`Was due <t:${ Math.floor(reminderDate.getTime() / 1000) }:f> (sorry, I'm late)`);
	});

	test('repeating reminders contain the next date, unless it was the last time', async () => {
		const reminderDate = new Date(Math.floor(Date.now() / 60_000) * 60_000);
		const recurrence = { unit: 'day', interval: 1, anchor: reminderDate, timezone: 'UTC' } as const;
		await addDueReminder({ reminderDate, recurrence });
		await addDueReminder({ reminderDate, recurrence: { ...recurrence, until: new Date(reminderDate.getTime() + 3_600_000) }, receiverIds: [BOB] });
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))[0].embeds[0].description).toContain(`next <t:${ reminderDate.getTime() / 1000 + 86_400 }:f>`);
		expect(sentTo(dmChannel(BOB))[0].embeds[0].description).toContain('last time');
	});

	test('reminders without a text make sense as well', async () => {
		await addDueReminder({ reminderContent: 'Reminder' });
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))[0].content).toBe('Your reminder is due!');
	});

	test('mentions roles', async () => {
		await addDueReminder({ sendInOriginalChannel: true, mention: ROLE });
		await sendReminders(discord.client);
		const [message] = sentTo(`/channels/${ CHANNEL }/messages`);
		expect(message.content).toContain(`<@${ ALICE }> <@&${ ROLE }>`);
		expect(message.allowed_mentions.roles).toEqual([ROLE]);
	});

	test('a deleted channel falls back to DMs and does not block other reminders', async () => {
		discord.state.fail = ({ path }) => path.startsWith('/channels/404') ? 404 : undefined;
		const broken = await addDueReminder({ sendInOriginalChannel: true, channelId: '404000000000000000' });
		const working = await addDueReminder({ receiverIds: [BOB] });
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(ALICE))[0].content).toContain('couldn\'t post');
		expect(sentTo(dmChannel(BOB))).toHaveLength(1);
		expect([await isDone(broken), await isDone(working)]).toEqual([true, true]);
	});

	test('closed DMs fall back to the channel without revealing private reminders', async () => {
		discord.state.fail = ({ path }) => path.startsWith('/channels/9') ? 403 : undefined;
		await addDueReminder({ isPrivate: true, reminderContent: 'secret' });
		await addDueReminder({ receiverIds: [BOB], reminderContent: 'public' });
		await sendReminders(discord.client);
		const messages = sentTo(`/channels/${ CHANNEL }/messages`);
		expect(messages).toHaveLength(2);
		expect(JSON.stringify(messages)).toContain('public');
		expect(JSON.stringify(messages)).not.toContain('secret');
	});

	test('outages are retried later, without sending to anyone twice', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		discord.state.fail = ({ path }) => path === dmChannel(BOB) ? 500 : undefined;
		const id = await addDueReminder({ receiverIds: [ALICE, BOB] });
		await sendReminders(discord.client);
		expect(await isDone(id)).toBe(false);

		discord.state.fail = undefined;
		const attempts = sentTo(dmChannel(BOB)).length;
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(BOB))).toHaveLength(attempts);

		vi.setSystemTime(Date.now() + 61_000);
		await sendReminders(discord.client);
		expect(sentTo(dmChannel(BOB))).toHaveLength(attempts + 1);
		expect(sentTo(dmChannel(ALICE))).toHaveLength(1);
		expect(await isDone(id)).toBe(true);
	});

	test('long overdue reminders are retried as well, but not forever', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		discord.state.fail = ({ path }) => path === dmChannel(ALICE) ? 500 : undefined;
		const id = await addDueReminder({ reminderDate: new Date(Date.now() - 30 * 86_400_000) });
		await sendReminders(discord.client);
		expect(await isDone(id)).toBe(false);

		vi.setSystemTime(Date.now() + 25 * 3_600_000);
		await sendReminders(discord.client);
		expect(await isDone(id)).toBe(true);
	});

	test.each([true, false])('nothing is sent twice if the database fails after sending (in channel: %s)', async sendInOriginalChannel => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const id = await addDueReminder({ sendInOriginalChannel });
		const updateOne = vi.spyOn(Collection.prototype, 'updateOne').mockRejectedValue(new Error('database is gone'));
		await sendReminders(discord.client);
		updateOne.mockRestore();
		expect(await isDone(id)).toBe(false);

		vi.setSystemTime(Date.now() + 61_000);
		await sendReminders(discord.client);
		expect(sentTo(sendInOriginalChannel ? `/channels/${ CHANNEL }/messages` : dmChannel(ALICE))).toHaveLength(1);
		expect(await isDone(id)).toBe(true);
	});

	test('slow requests do not delay other reminders', async () => {
		const { promise: blocked, resolve: respond } = Promise.withResolvers<void>();
		const send = discord.client.users.send.bind(discord.client.users);
		vi.spyOn(discord.client.users, 'send').mockImplementation(async (user, message) => {
			if (user === ALICE) await blocked;
			return send(user, message);
		});
		const slow = await addDueReminder();
		const first = sendReminders(discord.client);
		await vi.waitFor(() => expect(discord.client.users.send).toHaveBeenCalled());

		const other = await addDueReminder({ receiverIds: [BOB] });
		await sendReminders(discord.client);
		expect([await isDone(slow), await isDone(other)]).toEqual([false, true]);

		respond();
		await first;
		expect(sentTo(dmChannel(ALICE))).toHaveLength(1);
		expect(await isDone(slow)).toBe(true);
	});

	test('closed DMs are remembered, so new reminders are not confirmed blindly', async () => {
		await updateUserSettings(ALICE, { canReceiveDMs: true });
		discord.state.fail = ({ path }) => path.startsWith('/channels/9') ? 403 : undefined;
		await addDueReminder({ guildId: null });
		await sendReminders(discord.client);
		expect(await getUserSettings(ALICE)).not.toHaveProperty('canReceiveDMs');
	});

	test('closed DMs fall back to where the reminder was created, not to the default channel', async () => {
		discord.state.fail = ({ path }) => path.startsWith('/channels/9') ? 403 : undefined;
		await addDueReminder({ channelId: OTHER_CHANNEL, originChannelId: CHANNEL });
		await sendReminders(discord.client);
		expect(sentTo(`/channels/${ CHANNEL }/messages`)).toHaveLength(1);
		expect(sentTo(`/channels/${ OTHER_CHANNEL }/messages`)).toHaveLength(0);
	});

	test('recurring reminders are sent once and continue in the future', async () => {
		const anchor = new Date(Math.floor(Date.now() / 60_000) * 60_000 - 10 * 86_400_000 - 60_000);
		const id = await addDueReminder({ reminderDate: anchor, recurrence: { unit: 'day', interval: 1, anchor, timezone: 'UTC' } });
		await sendReminders(discord.client);
		await sendReminders(discord.client);
		const [message, ...others] = sentTo(dmChannel(ALICE));
		expect(others).toEqual([]);
		expect(message.components[1].components[0].custom_id).toBe(`manage-reminder:${ id }`);

		const reminder = await findReminderById(id);
		expect(reminder?.isComplete).toBe(false);
		expect(reminder).not.toHaveProperty('deliveredTo');
		expect(reminder!.reminderDate.getTime()).toBe(anchor.getTime() + 11 * 86_400_000);
	});

	test('editing a reminder while it is being sent is not lost', async () => {
		const id = await addDueReminder();
		const reminderDate = new Date(Date.now() + 3_600_000);
		let edited: Promise<unknown> | undefined;
		discord.state.fail = () => {
			edited ??= updateReminder(id, ALICE, { reminderContent: 'edited', reminderDate });
			return undefined;
		};
		await sendReminders(discord.client);
		await edited;
		const reminder = await findReminderById(id);
		expect(reminder).toMatchObject({ isComplete: false, reminderContent: 'edited', reminderDate });
		expect(reminder).not.toHaveProperty('deliveredTo');
	});
});

describe('daily summary', () => {
	const enable = (changes = {}) => {
		const due = new Date(Date.now() - 1000);
		return updateUserSettings(BOB, { timezone: 'UTC', summary: { hour: due.getUTCHours(), minute: due.getUTCMinutes(), nextAt: due }, ...changes });
	};
	const upcoming = { receiverIds: [BOB], reminderContent: 'dentist', reminderDate: new Date(Date.now() + 7_200_000) };

	afterEach(async () => { await disableSummary(BOB); });

	test('is skipped if there is nothing to do, then sent once a day', async () => {
		await enable();
		await sendSummaries(discord.client);
		expect(sentTo(dmChannel(BOB))).toHaveLength(0);

		await addDueReminder(upcoming);
		await enable();
		await Promise.all([sendSummaries(discord.client), sendSummaries(discord.client)]);
		const messages = sentTo(dmChannel(BOB));
		expect(messages).toHaveLength(1);
		expect(JSON.stringify(messages[0].embeds)).toContain('dentist');
		const { nextAt } = (await getUserSettings(BOB))!.summary!;
		expect(nextAt.getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000);
	});

	test('is retried after an outage, but not sent hours later', async () => {
		await addDueReminder({ ...upcoming, _id: createId() });
		discord.state.fail = ({ path }) => path === dmChannel(BOB) ? 500 : undefined;
		await enable();
		await sendSummaries(discord.client);
		expect((await getUserSettings(BOB))!.summary!.nextAt.getTime() - Date.now()).toBeLessThan(6 * 60_000);

		discord = createFakeDiscord();
		const hour = (new Date().getUTCHours() + 24 - 5) % 24;
		await enable({ summary: { hour, minute: 0, nextAt: new Date(Date.now() - 5 * 3_600_000) } });
		await sendSummaries(discord.client);
		expect(sentTo(dmChannel(BOB))).toHaveLength(0);
	});
});
