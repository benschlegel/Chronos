import { Collection } from 'mongodb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getCommandData } from '../src/handlers/command';
import { handleBotInteraction } from '../src/handlers/interaction';
import { createReminder, deleteGuildSettings, findReminderById, getAllUserReminders, getGuildSettings, getUserSettings, setReminderDone, updateGuildSettings, updateUserSettings } from '../src/utils/databaseAcces';
import { MAX_ACTIVE_REMINDERS } from '../src/utils/constants';
import { CreateReminder } from '../src/utils/DBTypes';
import { formatClock } from '../src/utils/time';
import { ALICE, BOB, CHANNEL, createFakeDiscord, createId, customIds, getComponents, getText, GUILD, LOCKED_CHANNEL, MEMBER_PERMISSIONS, OTHER_CHANNEL, READ_ONLY, ROLE } from './fakeDiscord';

const HOUR = 3_600_000;
const EPHEMERAL = 64;
const PRIVATE_LAYOUT = EPHEMERAL | (1 << 15);
const MENTION_EVERYONE = String(BigInt(MEMBER_PERMISSIONS) | (1n << 17n));
let discord: ReturnType<typeof createFakeDiscord>;

beforeEach(() => {
	discord = createFakeDiscord();
});

async function handle(interaction: any) {
	const start = discord.requests.length;
	await handleBotInteraction(interaction);
	const [first, ...followUps] = discord.requests.slice(start).filter(request => request.method !== 'GET');
	return { type: first.body.type, data: first.body.data, followUps: followUps.map(request => request.body) };
}

async function addReminder(changes: Partial<CreateReminder> = {}) {
	const reminder: CreateReminder = {
		_id: createId(), channelId: CHANNEL, guildId: GUILD, receiverIds: [ALICE], reminderContent: 'call mom',
		reminderDate: new Date(Date.now() + HOUR), sendInOriginalChannel: false, isComplete: false, ...changes,
	};
	await createReminder(reminder);
	return reminder;
}

const reminderOption = (value: string) => ({ name: 'reminder', type: 3, value });

describe('commands', () => {
	test('command definitions are valid', () => {
		expect(getCommandData().map(command => command.name).sort()).toEqual(['Remind me about this', 'daily-summary', 'feedback', 'help', 'list-reminders', 'privacy', 'remindme', 'server-reminders', 'server-settings', 'settings', 'show-reminder', 'snooze-presets', 'timezone']);
	});

	test('/remindme saves and confirms the reminder', async () => {
		const interaction = discord.command('remindme', [reminderOption('call mom in 2 hours')]);
		const { type, data } = await handle(interaction);
		expect(type).toBe(4);
		expect(getText(data)).toContain('call mom');
		expect(getText(data)).toContain('Using Europe/Vienna');
		expect(customIds(data)).toEqual(['add-remindee', 'edit-reminder', 'cancel-reminder', 'card-options']);
		expect(getText(data)).toMatch(/<t:\d+:R>/);
		expect(await findReminderById(interaction.id)).toMatchObject({ reminderContent: 'call mom', receiverIds: [ALICE], sendInOriginalChannel: false, guildId: GUILD });
	});

	test('/remindme in DMs', async () => {
		const interaction = discord.command('remindme', [reminderOption('in 2 hours')], { inDM: true });
		const { data } = await handle(interaction);
		expect(customIds(data)).toEqual(['edit-reminder', 'cancel-reminder', 'card-options']);
		expect(getText(data)).toContain('· in 2 hours\n');
		expect(await findReminderById(interaction.id)).toMatchObject({ reminderContent: 'Reminder', guildId: null });
	});

	test('there is a limit of active reminders per user', async () => {
		const userId = createId();
		for (let i = 0; i < MAX_ACTIVE_REMINDERS; i++) await addReminder({ receiverIds: [userId] });
		await addReminder({ receiverIds: [BOB, userId] });
		const interaction = discord.command('remindme', [reminderOption('x in 2 hours')], { userId });
		expect((await handle(interaction)).data.content).toContain('limit');
		expect(await findReminderById(interaction.id)).toBeNull();

		const [{ _id }] = await getAllUserReminders(userId);
		const snooze = discord.button(`snooze:${ _id }:10`, { userId });
		expect((await handle(snooze)).data.content).toContain('limit');
		await handle(discord.button(`cancel-reminder:${ _id }`, { userId }));
		const allowed = discord.command('remindme', [reminderOption('x in 2 hours')], { userId });
		await handle(allowed);
		expect(await findReminderById(allowed.id)).not.toBeNull();
	});

	test('/remindme explains invalid dates privately', async () => {
		const interaction = discord.command('remindme', [reminderOption('call mom')]);
		const { data } = await handle(interaction);
		expect(data.flags).toBe(EPHEMERAL);
		expect(await findReminderById(interaction.id)).toBeNull();
	});

	test('/remindme does not keep reminders that could not be confirmed', async () => {
		discord.state.fail = () => 404;
		const interaction = discord.command('remindme', [reminderOption('call mom in 2 hours')]);
		await handleBotInteraction(interaction);
		expect(await findReminderById(interaction.id)).toBeNull();
	});

	test('/remindme only mentions roles the user is allowed to mention', async () => {
		const resolved = { roles: { [ROLE]: { id: ROLE, name: 'team', permissions: '0', position: 1, mentionable: false } } };
		const options = [reminderOption('standup in 2 hours'), { name: 'mention', type: 9, value: ROLE }];

		const denied = discord.command('remindme', options, {}, resolved);
		expect((await handle(denied)).data.content).toContain('permission');
		expect(await findReminderById(denied.id)).toBeNull();

		const allowed = discord.command('remindme', options, { permissions: MENTION_EVERYONE }, resolved);
		await handle(allowed);
		expect(await findReminderById(allowed.id)).toMatchObject({ mention: ROLE, sendInOriginalChannel: true });
	});

	test('/remindme refuses channels the bot can not post in', async () => {
		const options = [reminderOption('x in 2 hours'), { name: 'send-to', type: 3, value: 'channel' }];
		const { data } = await handle(discord.command('remindme', options, { appPermissions: '0' }));
		expect(data.content).toContain('not allowed');
	});

	test('/remindme does not post in channels the user can only read', async () => {
		const options = [reminderOption('x in 2 hours'), { name: 'send-to', type: 3, value: 'channel' }];
		const interaction = discord.command('remindme', options, { permissions: READ_ONLY });
		expect((await handle(interaction)).data.content).toContain('You\'re not allowed');
		expect(await findReminderById(interaction.id)).toBeNull();
	});

	test('/remindme can be hidden from others, but only if it is sent via DM', async () => {
		const isPrivate = { name: 'private', type: 5, value: true };
		const interaction = discord.command('remindme', [reminderOption('buy a gift in 2 hours'), isPrivate]);
		const { data } = await handle(interaction);
		expect(data.flags).toBe(PRIVATE_LAYOUT);
		expect(customIds(data)).not.toContain('add-remindee');
		expect(await findReminderById(interaction.id)).toMatchObject({ isPrivate: true, sendInOriginalChannel: false, guildId: GUILD });

		const inChannel = discord.command('remindme', [reminderOption('buy a gift in 2 hours'), isPrivate, { name: 'send-to', type: 3, value: 'channel' }]);
		const refused = (await handle(inChannel)).data;
		expect(refused).toMatchObject({ flags: EPHEMERAL, content: expect.stringContaining('buy a gift in 2 hours') });
		expect(await findReminderById(inChannel.id)).toBeNull();
	});

	test('/remindme sends reminders where the user wants them', async () => {
		const create = async (...options: object[]) => {
			const interaction = discord.command('remindme', [reminderOption('x in 2 hours'), ...options]);
			await handle(interaction);
			return (await findReminderById(interaction.id))?.sendInOriginalChannel;
		};
		expect(await create()).toBe(false);
		expect(await create({ name: 'send-to', type: 3, value: 'dm' })).toBe(false);
		expect(await create({ name: 'send-to', type: 3, value: 'channel' })).toBe(true);
	});

	test('/remindme can send to another channel, if everyone is allowed to post there', async () => {
		const create = async (channelId: string, options: object[] = [], userId = ALICE) => {
			const resolved = { channels: { [channelId]: { id: channelId, type: 0, name: 'x', permissions: '0' } } };
			const interaction = discord.command('remindme', [reminderOption('x in 2 hours'), { name: 'channel', type: 7, value: channelId }, ...options], { userId }, resolved);
			const { data } = await handle(interaction);
			return { data, reminder: await findReminderById(interaction.id) };
		};
		expect((await create(OTHER_CHANNEL)).reminder).toMatchObject({ channelId: OTHER_CHANNEL, originChannelId: CHANNEL, sendInOriginalChannel: true });
		expect((await create(LOCKED_CHANNEL)).data.content).toContain('I\'m not allowed');
		const conflict = await create(OTHER_CHANNEL, [{ name: 'send-to', type: 3, value: 'dm' }]);
		expect(conflict.data.content).toContain('`send-to`');
		expect(conflict.reminder).toBeNull();
	});

	test('long reminders keep their preview and full text', async () => {
		const text = `${ 'very long '.repeat(20) }tomorrow at 9am`;
		const { data: { choices } } = await handle(discord.autocomplete('remindme', reminderOption(text)));
		expect(choices).toHaveLength(1);
		expect(choices[0].value.length).toBeLessThanOrEqual(100);

		const interaction = discord.command('remindme', [reminderOption(choices[0].value)]);
		await handle(interaction);
		expect((await findReminderById(interaction.id))?.reminderContent).toBe('very long '.repeat(20).trim());
		expect((await handle(discord.command('remindme', [reminderOption(choices[0].value)], { userId: BOB }))).data.content).toContain('type your reminder again');
	});

	test('suggestions for long reminders still work after typing more', async () => {
		const suggest = async (text: string) => (await handle(discord.autocomplete('remindme', reminderOption(text)))).data.choices;
		const text = 'very long '.repeat(20);
		const choices = await suggest(text);
		expect(new Set(choices.map(({ value }: { value: string }) => value)).size).toBe(5);
		await suggest(`${ text }or longer`);
		await suggest('short');

		const interaction = discord.command('remindme', [reminderOption(choices[1].value)]);
		await handle(interaction);
		const reminder = await findReminderById(interaction.id);
		expect(reminder?.reminderContent).toBe(text.trim());
		expect(Math.abs(reminder!.reminderDate.getTime() - Date.now() - 3 * HOUR)).toBeLessThan(60_000);
	});

	test('autocomplete previews reminders and searches existing ones', async () => {
		const preview = await handle(discord.autocomplete('remindme', reminderOption('call mom in 2 hours')));
		expect(preview).toMatchObject({ type: 8, data: { choices: [{ value: 'call mom in 2 hours' }] } });

		const { _id } = await addReminder({ receiverIds: ['searcher'] });
		const interaction = discord.autocomplete('show-reminder', { name: 'reminder', type: 3, value: 'MOM' });
		interaction.user.id = 'searcher';
		expect((await handle(interaction)).data.choices).toMatchObject([{ value: _id }]);
	});

	test('/show-reminder shows the reminder privately', async () => {
		const userId = '200000000000000008';
		const later = await addReminder({ receiverIds: [userId], reminderContent: 'dentist' });
		const first = await addReminder({ receiverIds: [userId], reminderDate: new Date(Date.now() + HOUR / 2) });
		const show = (value: string) => handle(discord.command('show-reminder', [{ name: 'reminder', type: 3, value }], { userId }));
		expect((await show(later._id)).data.flags).toBe(PRIVATE_LAYOUT);
		for (const input of ['2', 'DENT']) expect(getText((await show(input)).data)).toContain('dentist');
		for (const input of ['3', 'x', '0']) expect((await show(input)).data.content).toContain('❌');

		await setReminderDone(first);
		expect(getText((await show(later._id)).data)).toContain('dentist');
		expect((await show(first._id)).data.content).toContain('❌');
		const { _id: foreign } = await addReminder({ receiverIds: [BOB] });
		expect((await show(foreign)).data.content).toContain('❌');
	});

	test('/timezone changes how times are understood', async () => {
		await handle(discord.command('timezone', [{ name: 'timezone', type: 3, value: 'tokyo' }], { userId: BOB }));
		const interaction = discord.command('remindme', [reminderOption('x tomorrow at 9am')], { userId: BOB });
		const { data } = await handle(interaction);
		expect((await findReminderById(interaction.id))?.reminderDate.getUTCHours()).toBe(0);
		expect(getText(data)).not.toContain('Using');
		await updateUserSettings(BOB, { timezone: 'Europe/Vienna' });

		const invalid = await handle(discord.command('timezone', [{ name: 'timezone', type: 3, value: 'middle earth' }]));
		expect(invalid.data.content).toContain('❌');
	});

	test('messages can be turned into private reminders', async () => {
		const message = { id: createId(), content: 'Please review my PR' };
		const { type, data } = await handle(discord.messageCommand('Remind me about this', message));
		expect(type).toBe(9);
		expect(JSON.stringify(data.components)).toContain('Please review my PR');

		const submit = discord.modal(data.custom_id, { when: 'in 2 hours', content: 'Review PR' });
		const confirmation = await handle(submit);
		expect(confirmation.data.flags).toBe(PRIVATE_LAYOUT);
		expect(await findReminderById(submit.id)).toMatchObject({
			reminderContent: 'Review PR', isPrivate: true, messageUrl: `https://discord.com/channels/${ GUILD }/${ CHANNEL }/${ message.id }`,
		});
	});
});

describe('buttons', () => {
	test('others can join and leave, but not change the reminder', async () => {
		const { _id } = await addReminder();
		const joined = await handle(discord.button(`add-remindee:${ _id }`, { userId: BOB }));
		expect(joined.type).toBe(7);
		expect(getText(joined.data)).toContain(BOB);
		expect(joined.followUps[0]).toMatchObject({ flags: EPHEMERAL, content: expect.stringContaining('instead of via DM') });

		for (const action of ['edit-reminder', 'toggle-delivery', 'add-remindee']) {
			expect((await handle(discord.button(`${ action }:${ _id }`, { userId: BOB }))).data.flags).toBe(EPHEMERAL);
		}

		await handle(discord.button(`cancel-reminder:${ _id }`, { userId: BOB }));
		expect(await findReminderById(_id)).toMatchObject({ receiverIds: [ALICE], isComplete: false });
	});

	test('joining only switches to the channel if the owner is allowed to write there', async () => {
		const allowed = await addReminder();
		await handle(discord.button(`add-remindee:${ allowed._id }`, { userId: BOB }));
		expect(await findReminderById(allowed._id)).toMatchObject({ receiverIds: [ALICE, BOB], sendInOriginalChannel: true });

		// alice owns the server
		const denied = await addReminder({ channelId: LOCKED_CHANNEL, receiverIds: [BOB] });
		const { data } = await handle(discord.button(`add-remindee:${ denied._id }`, { userId: ALICE }));
		expect(getText(data)).toContain('Via DM');
		expect(await findReminderById(denied._id)).toMatchObject({ receiverIds: [BOB, ALICE], sendInOriginalChannel: false });
	});

	test('more options are only shown to the creator, and stay open after choosing one', async () => {
		const { _id } = await addReminder({ recurrence: { unit: 'day', interval: 1, anchor: new Date(), timezone: 'UTC' } });
		const options = ['toggle-delivery', 'toggle-until-done', 'skip-next', 'select-early'];
		const main = ['add-remindee', 'edit-reminder', 'cancel-reminder', 'card-options'];
		expect((await handle(discord.button(`card-options:${ _id }:show`, { userId: BOB }))).data.flags).toBe(EPHEMERAL);
		expect(customIds((await handle(discord.button(`card-options:${ _id }:show`))).data)).toEqual([...main, ...options]);
		expect(customIds((await handle(discord.button(`toggle-until-done:${ _id }`))).data)).toEqual([...main, ...options]);
		expect(customIds((await handle(discord.button(`toggle-delivery:${ _id }`))).data)).toEqual([...main, ...options]);
		expect(customIds((await handle(discord.button(`card-options:${ _id }:hide`))).data)).toEqual(main);
	});

	test('delivery can be toggled, if the bot is allowed to post', async () => {
		const { _id } = await addReminder();
		const denied = await handle(discord.button(`toggle-delivery:${ _id }`, { appPermissions: '0' }));
		expect(denied.data.flags).toBe(EPHEMERAL);
		const { type, data } = await handle(discord.button(`toggle-delivery:${ _id }`));
		expect(type).toBe(7);
		expect(getText(data)).toContain(`In <#${ CHANNEL }>`);
		expect((await findReminderById(_id))?.sendInOriginalChannel).toBe(true);
	});

	test('delivery can not be toggled for channels the user can only read', async () => {
		const here = await addReminder();
		expect((await handle(discord.button(`toggle-delivery:${ here._id }`, { permissions: READ_ONLY }))).data.content).toContain('not allowed');
		const elsewhere = await addReminder({ channelId: LOCKED_CHANNEL, receiverIds: [BOB] });
		for (const inDM of [false, true]) {
			await handleBotInteraction(discord.button(`toggle-delivery:${ elsewhere._id }`, { userId: BOB, inDM }));
			expect(discord.requests.at(-1)!.body.data.content).toContain('not allowed');
		}
		expect((await findReminderById(elsewhere._id))?.sendInOriginalChannel).toBe(false);

		const allowed = await addReminder({ channelId: OTHER_CHANNEL, receiverIds: [BOB] });
		await handleBotInteraction(discord.button(`toggle-delivery:${ allowed._id }`, { userId: BOB }));
		expect((await findReminderById(allowed._id))?.sendInOriginalChannel).toBe(true);
	});

	test('canceling can be undone', async () => {
		const { _id } = await addReminder();
		const canceled = await handle(discord.button(`cancel-reminder:${ _id }`));
		expect(customIds(canceled.data)).toEqual(['restore-reminder']);
		const restored = await handle(discord.button(`restore-reminder:${ _id }`));
		expect(customIds(restored.data)).toContain('edit-reminder');
		expect((await findReminderById(_id))?.isComplete).toBe(false);
	});

	test('editing is prefilled and keeps the exact date if only the text changes', async () => {
		const { _id, reminderDate } = await addReminder();
		const { type, data } = await handle(discord.button(`edit-reminder:${ _id }`));
		expect(type).toBe(9);
		const [content, when] = data.components.map((label: any) => label.component.value);
		expect(content).toBe('call mom');

		await handle(discord.modal(data.custom_id, { content: 'call dad', when, repeat: '' }, { message: {} }));
		expect(await findReminderById(_id)).toMatchObject({ reminderContent: 'call dad', reminderDate });

		const invalid = await handle(discord.modal(data.custom_id, { content: 'x', when: 'whenever', repeat: '' }, { message: {} }));
		expect(invalid.data.flags).toBe(EPHEMERAL);
		await handle(discord.modal(data.custom_id, { content: 'call dad', when: 'in 5 hours', repeat: '' }, { message: {} }));
		expect((await findReminderById(_id))!.reminderDate.getTime()).toBeGreaterThan(reminderDate.getTime());
	});

	test('buttons of messages sent before v2 still work', async () => {
		const { _id } = await addReminder({ guildId: undefined });
		const fromFooter = await handle(discord.button('refresh-reminder', { message: { embeds: [{ footer: { text: _id } }] } }));
		expect(fromFooter).toMatchObject({ type: 7, data: { content: null, embeds: [], flags: 1 << 15 } });
		const list = await handle(discord.button('next-page', { message: { embeds: [{ footer: { text: 'Page 1/2' } }] } }));
		expect(list).toMatchObject({ type: 4, data: { flags: PRIVATE_LAYOUT } });
	});

	test('snoozing creates a new reminder, only for people who were reminded', async () => {
		const reminder = await addReminder({ receiverIds: [ALICE, BOB], sendInOriginalChannel: true });
		const { _id } = reminder;
		await setReminderDone(reminder);

		const interaction = discord.button(`snooze:${ _id }:60`, { userId: BOB });
		expect((await handle(interaction)).data.flags).toBe(PRIVATE_LAYOUT);
		const snoozed = await findReminderById(interaction.id);
		expect(snoozed).toMatchObject({ receiverIds: [BOB], reminderContent: 'call mom', sendInOriginalChannel: true });
		expect(Math.abs(snoozed!.reminderDate.getTime() - Date.now() - HOUR)).toBeLessThan(10_000);

		const readOnly = discord.button(`snooze:${ _id }:60`, { userId: BOB, permissions: READ_ONLY });
		await handle(readOnly);
		expect((await findReminderById(readOnly.id))?.sendInOriginalChannel).toBe(false);

		const stranger = discord.button(`snooze:${ _id }:60`, { userId: '200000000000000007' });
		await handle(stranger);
		expect(await findReminderById(stranger.id)).toBeNull();
	});

	test('custom snooze in DMs replaces the message', async () => {
		const { _id } = await addReminder({ guildId: null });
		const { data } = await handle(discord.button(`snooze-custom:${ _id }`, { inDM: true }));
		const submit = discord.modal(data.custom_id, { when: 'in 3 hours' }, { inDM: true, message: {} });
		expect((await handle(submit)).type).toBe(7);
		expect(await findReminderById(submit.id)).not.toBeNull();
	});

	test('only people who were reminded can remove the message', async () => {
		const { _id } = await addReminder();
		const mentions = [{ id: ALICE, username: 'alice', discriminator: '0' }];
		expect((await handle(discord.button(`delete-reminder:${ _id }`, { userId: BOB, message: { mentions } }))).data.flags).toBe(EPHEMERAL);
		await handleBotInteraction(discord.button(`delete-reminder:${ _id }`, { message: { mentions } }));
		expect(discord.requests.at(-2)?.method).toBe('DELETE');
		expect(customIds(discord.requests.at(-1)!.body)).toEqual(['undo-done']);
	});

	test('only the creator can remove a message that others still need', async () => {
		const { _id } = await addReminder({ receiverIds: [ALICE, BOB] });
		const message = { mentions: [ALICE, BOB].map(id => ({ id, username: id, discriminator: '0' })) };
		expect((await handle(discord.button(`delete-reminder:${ _id }`, { userId: BOB, message }))).data.content).toContain('Others');
		await handleBotInteraction(discord.button(`delete-reminder:${ _id }`, { message }));
		expect(discord.requests.at(-2)?.method).toBe('DELETE');
		expect(customIds(discord.requests.at(-1)!.body)).toEqual(['undo-done']);
	});

	test('failures are reported to the user', async () => {
		const { data } = await handle(discord.modal('snooze-modal:123', {}));
		expect(data).toMatchObject({ flags: EPHEMERAL, content: expect.stringContaining('went wrong') });
	});
});

describe('list', () => {
	test('is private, paginated and leads to the reminder', async () => {
		const userId = '200000000000000005';
		for (let i = 1; i <= 7; i++) await addReminder({ receiverIds: [userId], reminderContent: `task ${ i }`, reminderDate: new Date(Date.now() + i * HOUR) });

		const first = await handle(discord.command('list-reminders', [], { userId }));
		expect(first.data.flags).toBe(PRIVATE_LAYOUT);
		expect(getText(first.data)).toContain('Page 1/2 · 7 reminders');
		const buttons = getComponents(first.data).filter(component => component.custom_id);
		expect(buttons.filter(({ custom_id: id }) => id.startsWith('open-reminder'))).toHaveLength(5);

		const message = { flags: EPHEMERAL };
		const second = await handle(discord.button(buttons.find(({ custom_id: id }) => id.endsWith('next')).custom_id, { userId, message }));
		expect(second.type).toBe(7);
		expect(getText(second.data)).toContain('6️⃣ **task 6**');

		const card = await handle(discord.button(buttons[0].custom_id, { userId, message }));
		expect(getText(card.data)).toContain('task 1');
		expect(customIds(card.data)).toEqual(['edit-reminder', 'cancel-reminder', 'card-options', 'list-page']);
		expect(getText(card.data)).not.toContain('👥');
		const id = buttons[0].custom_id.split(':')[1];
		expect(getText((await handle(discord.select('select-reminder', id, { userId, message }))).data)).toContain('task 1');
	});

	test('can be limited to direct messages or channels', async () => {
		const userId = createId();
		for (let i = 1; i <= 7; i++) await addReminder({ receiverIds: [userId], reminderContent: `task ${ i }`, reminderDate: new Date(Date.now() + i * HOUR), sendInOriginalChannel: i === 1 });
		const show = (value: string) => handle(discord.command('list-reminders', [{ name: 'show', type: 3, value }], { userId }));

		const direct = await show('dm');
		expect(getText(direct.data)).toContain('Page 1/2 · 6 reminders');
		expect(getText(direct.data)).not.toContain('**task 1**');
		expect(getText(direct.data)).toContain('2️⃣ **task 2**');

		const next = getComponents(direct.data).find(({ custom_id: id }) => id?.includes(':next')).custom_id;
		const second = await handle(discord.button(next, { userId, message: { flags: EPHEMERAL } }));
		expect(getText(second.data)).toContain('7️⃣ **task 7**');
		expect(getText(second.data)).not.toContain('**task 1**');

		const channel = await show('channel');
		expect(getText(channel.data)).toContain('**task 1**');
		const all = getComponents(channel.data).find(({ custom_id: id }) => id?.includes(':all'));
		expect(all.label).toBe('Show all (7)');
		expect(getText((await handle(discord.button(all.custom_id, { userId, message: { flags: EPHEMERAL } }))).data)).toContain('7 reminders');
	});

	test('does not show reminders of others', async () => {
		const { _id } = await addReminder();
		const { data } = await handle(discord.select('select-reminder', _id, { userId: '200000000000000006' }));
		expect(JSON.stringify(data)).not.toContain('call mom');
		expect(await getAllUserReminders('200000000000000006')).toEqual([]);
	});
});

describe('recurring reminders', () => {
	test('can be created and are displayed', async () => {
		const interaction = discord.command('remindme', [reminderOption('standup every weekday at 9:30')]);
		const { data } = await handle(interaction);
		expect(getText(data)).toContain('every weekday');
		expect(await findReminderById(interaction.id)).toMatchObject({ reminderContent: 'standup', recurrence: { unit: 'week', days: [1, 2, 3, 4, 5], timezone: 'Europe/Vienna' } });

		const preview = await handle(discord.autocomplete('remindme', reminderOption('standup every weekday at 9:30')));
		expect(preview.data.choices[0].name).toContain('(every weekday) → standup');
	});

	test('repeating can be added, changed and removed by editing', async () => {
		const { _id, reminderDate } = await addReminder();
		const edit = async (repeat: string, changedWhen?: string) => {
			const { data } = await handle(discord.button(`edit-reminder:${ _id }`));
			const when = changedWhen ?? data.components[1].component.value;
			return handle(discord.modal(data.custom_id, { content: 'x', when, repeat }, { message: {} }));
		};
		await edit('every monday and thursday');
		expect(await findReminderById(_id)).toMatchObject({ reminderDate, recurrence: { unit: 'week', days: [1, 4], anchor: reminderDate } });
		expect((await edit('sometimes')).data.flags).toBe(EPHEMERAL);
		expect((await edit('every minute')).data.flags).toBe(EPHEMERAL);
		expect((await edit('every day until 5pm')).data.flags).toBe(EPHEMERAL);
		await edit('every day until june');
		expect((await findReminderById(_id))?.recurrence?.until).toBeInstanceOf(Date);
		await edit('every day at 8am');
		const daily = (await findReminderById(_id))!;
		expect(formatClock(daily.reminderDate, 'Europe/Vienna')).toBe('08:00');
		expect(daily.recurrence).toMatchObject({ unit: 'day', anchor: daily.reminderDate });
		await edit('', 'every day at 8am');
		expect(await findReminderById(_id)).toMatchObject({ recurrence: { unit: 'day' } });
		await edit('');
		expect(await findReminderById(_id)).not.toHaveProperty('recurrence');
	});

	test('several times per day can be moved to one of them, but not to a different time', async () => {
		const { _id } = await addReminder();
		const modal = async () => (await handle(discord.button(`edit-reminder:${ _id }`))).data;
		const edit = async (when: string, repeat?: string) => {
			const { custom_id, components } = await modal();
			return handle(discord.modal(custom_id, { content: 'x', when, repeat: repeat ?? components[2].component.value }, { message: {} }));
		};
		await edit('tomorrow at 9am', 'every day at 9am and 9pm');
		const before = await findReminderById(_id);
		const year = new Date().getFullYear() + 1;

		expect((await edit(`2 Jan ${ year }, 14:00`)).data.content).toContain('several times');
		expect(await findReminderById(_id)).toEqual(before);
		await edit(`2 Jan ${ year }, 21:00`);
		const moved = (await findReminderById(_id))!;
		expect(moved.reminderDate).toEqual(new Date(`${ year }-01-02T20:00:00Z`));
		expect(moved.recurrence).toMatchObject({ anchor: moved.reminderDate, times: [{ hour: 9, minute: 0 }, { hour: 21, minute: 0 }] });
	});

	test('the longest repetition can be edited', async () => {
		const times = Array.from({ length: 10 }, (_, i) => ({ hour: 10 + i, minute: 30 }));
		const recurrence = { unit: 'week', interval: 999, days: [0, 1, 2, 3, 4, 5, 6], times, anchor: new Date(), timezone: 'UTC', until: new Date('2030-09-30T20:30:00Z') } as const;
		const { _id } = await addReminder({ recurrence: { ...recurrence, days: [...recurrence.days] } });
		const { value, max_length } = (await handle(discord.button(`edit-reminder:${ _id }`))).data.components[2].component;
		expect(value.length).toBeGreaterThan(150);
		expect(value.length).toBeLessThanOrEqual(max_length);
	});

	test('can be managed from the message that was sent', async () => {
		const { _id } = await addReminder();
		expect(getText((await handle(discord.button(`manage-reminder:${ _id }`))).data)).toContain('call mom');
		expect(JSON.stringify((await handle(discord.button(`manage-reminder:${ _id }`, { userId: BOB }))).data)).not.toContain('call mom');
	});
});

describe('without the bot being a member', () => {
	test.each(['guild', 'group'] as const)('reminders are private and sent via DM (%s)', async external => {
		const userId = createId();
		const interaction = discord.command('remindme', [reminderOption('call mom in 2 hours')], { userId, external });
		await handleBotInteraction(interaction);
		expect(discord.requests.map(request => request.path)).toEqual(['/users/@me/channels', expect.stringContaining('/messages'), expect.stringContaining('/callback'), expect.stringContaining('/webhooks')]);
		const { data } = discord.requests[2].body;
		expect(data.flags).toBe(PRIVATE_LAYOUT);
		expect(customIds(data)).toEqual(['edit-reminder', 'cancel-reminder', 'card-options', 'list-page']);
		expect(await findReminderById(interaction.id)).toMatchObject({ guildId: null, isPrivate: true, sendInOriginalChannel: false });

		await handleBotInteraction(discord.command('remindme', [reminderOption('call mom in 2 hours')], { userId, external }));
		expect(discord.requests).toHaveLength(5);
	});

	test('no reminder is created if the user can not be reached', async () => {
		discord.state.fail = ({ path }) => path.startsWith('/channels/') ? 403 : undefined;
		const interaction = discord.command('remindme', [reminderOption('call mom in 2 hours')], { userId: createId(), external: 'guild' });
		await handleBotInteraction(interaction);
		expect(discord.requests.at(-1)!.body.data.content).toContain('direct messages');
		expect(await findReminderById(interaction.id)).toBeNull();
	});

	test('messages keep their text', async () => {
		const { data } = await handle(discord.messageCommand('Remind me about this', { id: createId(), content: 'Please review my PR' }, { external: 'guild' }));
		expect(JSON.stringify(data.components)).toContain('Please review my PR');
	});

	test('sending in the channel is refused', async () => {
		const options = [reminderOption('x in 2 hours'), { name: 'send-to', type: 3, value: 'channel' }];
		expect((await handle(discord.command('remindme', options, { external: 'group' }))).data.content).toContain('not a member');
	});
});

describe('/daily-summary', () => {
	const summary = (name: string, options: object[] = [], userId = ALICE) => discord.command('daily-summary', [{ name, type: 1, options }], { userId });

	test('show lists upcoming reminders', async () => {
		const userId = createId();
		expect(JSON.stringify((await handle(summary('show', [], userId))).data.embeds)).toContain('Nothing');
		await addReminder({ receiverIds: [userId], reminderContent: 'soon' });
		await addReminder({ receiverIds: [userId], reminderContent: 'later', reminderDate: new Date(Date.now() + 72 * HOUR) });
		await addReminder({ receiverIds: [userId], reminderContent: 'too far away', reminderDate: new Date(Date.now() + 200 * HOUR) });
		const { data } = await handle(summary('show', [], userId));
		expect(data.flags).toBe(EPHEMERAL);
		expect(data.embeds[0].fields.map((field: any) => field.value)).toEqual([expect.stringContaining('soon'), expect.stringContaining('later')]);
	});

	test('is opt-in, follows the timezone and can be disabled', async () => {
		await updateUserSettings(ALICE, { canReceiveDMs: true, timezone: 'Europe/Vienna' });
		expect((await getUserSettings(ALICE))?.summary).toBeUndefined();

		const invalid = await handle(summary('enable', [{ name: 'time', type: 3, value: 'whenever' }]));
		expect(invalid.data.content).toContain('🤔');
		await handle(summary('enable', [{ name: 'time', type: 3, value: '7:30' }]));
		const before = (await getUserSettings(ALICE))!.summary!;
		expect(before).toMatchObject({ hour: 7, minute: 30 });
		expect(before.nextAt.getTime()).toBeGreaterThan(Date.now());

		await handle(discord.command('timezone', [{ name: 'timezone', type: 3, value: 'Asia/Tokyo' }]));
		expect((await getUserSettings(ALICE))!.summary!.nextAt.getUTCHours()).toBe(22);
		await updateUserSettings(ALICE, { timezone: 'Europe/Vienna' });

		await handle(discord.button('disable-summary', { inDM: true }));
		expect((await getUserSettings(ALICE))?.summary).toBeUndefined();
	});
});

describe('/server-settings', () => {
	const MANAGE_GUILD = String(1n << 5n);
	const settings = (name: string, options: object[] = [], permissions = MANAGE_GUILD, resolved = {}) => discord.command('server-settings', [{ name, type: 1, options }], { permissions }, resolved);
	const channelOption = (id: string): [object[], string, object] => [[{ name: 'channel', type: 7, value: id }], MANAGE_GUILD, { channels: { [id]: { id, type: 0, name: 'x', permissions: '0' } } }];
	const inChannel = { name: 'send-to', type: 3, value: 'channel' };

	beforeEach(() => updateGuildSettings(GUILD, { reminderChannelId: undefined, roleMentions: undefined, mentionRoleId: undefined }));

	test('are deleted without affecting other servers', async () => {
		const otherGuild = '100000000000000099';
		await updateGuildSettings(GUILD, { reminderChannelId: CHANNEL });
		await updateGuildSettings(otherGuild, { reminderChannelId: OTHER_CHANNEL });
		// cached
		expect((await getGuildSettings(GUILD)).reminderChannelId).toBe(CHANNEL);
		await deleteGuildSettings(GUILD);
		expect(await getGuildSettings(GUILD)).toEqual({ _id: GUILD });
		expect((await getGuildSettings(otherGuild)).reminderChannelId).toBe(OTHER_CHANNEL);
		await deleteGuildSettings(otherGuild);
	});

	test('requires permissions', async () => {
		expect((await handle(settings('channel', [], '0'))).data.content).toContain('Manage Server');
		expect((await handle(settings('show'))).data.content).toContain('where they were created');
	});

	test('the default channel is used for new reminders', async () => {
		expect((await handle(settings('channel', ...channelOption(LOCKED_CHANNEL)))).data.content).toContain('not allowed');
		await handle(settings('channel', ...channelOption(OTHER_CHANNEL)));
		expect((await getGuildSettings(GUILD)).reminderChannelId).toBe(OTHER_CHANNEL);

		const interaction = discord.command('remindme', [reminderOption('x in 2 hours'), inChannel], { appPermissions: '0' });
		await handle(interaction);
		expect(await findReminderById(interaction.id)).toMatchObject({ channelId: OTHER_CHANNEL, originChannelId: CHANNEL });

		const fromMessage = discord.modal(`remind-message-modal:${ CHANNEL }:123`, { when: 'in 2 hours', content: 'x' });
		await handle(fromMessage);
		expect(await findReminderById(fromMessage.id)).toMatchObject({ channelId: OTHER_CHANNEL, originChannelId: CHANNEL });

		await handle(settings('channel'));
		expect((await getGuildSettings(GUILD)).reminderChannelId).toBeUndefined();
	});

	test('updates never contain empty operators, which MongoDB 4.4 rejects', async () => {
		const updateOne = vi.spyOn(Collection.prototype, 'updateOne');
		await updateGuildSettings(GUILD, { reminderChannelId: CHANNEL });
		await updateGuildSettings(GUILD, { reminderChannelId: undefined });
		expect(updateOne.mock.calls.map(([, update]) => Object.keys(update))).toEqual([['$set'], ['$unset']]);
		updateOne.mockRestore();
	});

	test('role mentions can be restricted or allowed', async () => {
		const resolved = { roles: { [ROLE]: { id: ROLE, name: 'team', permissions: '0', position: 1, mentionable: true }, [GUILD]: { id: GUILD, name: '@everyone', permissions: '0', position: 0, mentionable: false } } };
		const mention = async (role: string, roles: string[] = []) => {
			const interaction = discord.command('remindme', [reminderOption('x in 2 hours'), { name: 'mention', type: 9, value: role }], { roles }, resolved);
			await handle(interaction);
			return await findReminderById(interaction.id) !== null;
		};
		expect(await mention(ROLE)).toBe(true);
		await handle(settings('role-mentions', [{ name: 'allowed', type: 3, value: 'nobody' }, { name: 'role', type: 8, value: ROLE }], MANAGE_GUILD, resolved));
		expect(await mention(ROLE)).toBe(false);
		expect(await mention(ROLE, [ROLE])).toBe(true);
		expect(await mention(GUILD, [ROLE])).toBe(false);
	});
});
