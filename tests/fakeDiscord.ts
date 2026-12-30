import { Client, GatewayIntentBits, Partials } from 'discord.js';

export interface SentRequest { method: string, path: string, body: any }

export const GUILD = '100000000000000001';
export const CHANNEL = '100000000000000002';
export const DM_CHANNEL = '100000000000000003';
export const OTHER_CHANNEL = '100000000000000005';
export const LOCKED_CHANNEL = '100000000000000006';
export const NO_EMBED_CHANNEL = '100000000000000010';
export const PRIVATE_THREAD = '100000000000000011';
export const ROLE = '100000000000000004';
export const MODERATOR_ROLE = '100000000000000012';
export const THREAD_MODERATOR_ROLE = '100000000000000013';
export const BOT = '100000000000000009';
export const ALICE = '200000000000000001';
export const BOB = '200000000000000002';

const ALL_PERMISSIONS = String((1n << 53n) - 1n);
export const READ_ONLY = String(1n << 10n);
// view channels, send messages, embed links
export const MEMBER_PERMISSIONS = String((1n << 10n) | (1n << 11n) | (1n << 14n));
let nextId = 300000000000000000n;
export const createId = () => String(nextId++);

const user = (id: string) => ({ id, username: `user${ id.slice(-1) }`, discriminator: '0', global_name: null, avatar: null, bot: id === BOT });

export function getComponents(data: any): any[] {
	return (data.components ?? []).flatMap((component: any) => [component, ...getComponents(component), ...(component.accessory ? [component.accessory] : [])]);
}

export const getText = (data: any) => getComponents(data).filter(component => component.type === 10).map(component => component.content).join('\n');

export const customIds = (data: any) => getComponents(data).filter(component => component.custom_id).map(component => component.custom_id.split(':')[0]);

export function createFakeDiscord() {
	const requests: SentRequest[] = [];
	// returned status fails the request
	const state = { fail: undefined as ((request: SentRequest) => number | undefined) | undefined };

	const client = new Client({
		intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
		partials: [Partials.Channel],
		rest: {
			retries: 0,
			makeRequest: async (url, init) => {
				const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
				const request = { method: String(init.method), path: new URL(url).pathname.replace(/^\/api\/v10/, ''), body };
				requests.push(request);

				const respond = (status: number, data?: unknown) => new Response(data ? JSON.stringify(data) : null, { status, headers: data ? { 'Content-Type': 'application/json' } : {} }) as any;
				const status = state.fail?.(request);
				if (status) return respond(status, { code: 50007, message: 'fake error' });
				if (request.path === '/users/@me/channels') return respond(200, { id: `9${ body.recipient_id.slice(1) }`, type: 1, recipients: [user(body.recipient_id)] });
				if (/^\/channels\/\d+\/messages$/.test(request.path)) return respond(200, createMessage(createId(), {}));
				const [, memberId] = /^\/guilds\/\d+\/members\/(\d+)$/.exec(request.path) ?? [];
				if (memberId) return respond(200, { user: user(memberId), roles: [], flags: 0, joined_at: new Date().toISOString() });
				return respond(204);
			},
		},
	});
	client.token = 'fake-token';
	client.rest.setToken('fake-token');
	const internals = client as any;
	internals.user = internals.users._add(user(BOT));
	const guild = internals.guilds._add({
		id: GUILD, name: 'guild', owner_id: ALICE, members: [], emojis: [], stickers: [],
		roles: [
			{ id: GUILD, name: '@everyone', permissions: MEMBER_PERMISSIONS, position: 0, mentionable: false },
			{ id: ROLE, name: 'team', permissions: '0', position: 1, mentionable: false },
			{ id: MODERATOR_ROLE, name: 'moderator', permissions: String(1n << 13n), position: 2, mentionable: false },
			{ id: THREAD_MODERATOR_ROLE, name: 'thread moderator', permissions: String((1n << 13n) | (1n << 34n)), position: 3, mentionable: false },
		],
		channels: [
			{ id: CHANNEL, type: 0, name: 'general' },
			{ id: OTHER_CHANNEL, type: 0, name: 'reminders' },
			{ id: LOCKED_CHANNEL, type: 0, name: 'locked', permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: String(1n << 11n) }] },
			{ id: NO_EMBED_CHANNEL, type: 0, name: 'plain', permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: String(1n << 14n) }] },
		],
		threads: [{ id: PRIVATE_THREAD, type: 12, name: 'private', parent_id: OTHER_CHANNEL, guild_id: GUILD, thread_metadata: { archived: false, auto_archive_duration: 1440, archive_timestamp: new Date().toISOString(), locked: false } }],
	});
	guild.members._add({ user: user(BOT), roles: [] });

	function createMessage(id: string, message: object) {
		return {
			id, channel_id: CHANNEL, author: user(BOT), content: '', embeds: [], components: [], attachments: [], mentions: [], mention_roles: [],
			timestamp: new Date().toISOString(), edited_timestamp: null, tts: false, pinned: false, type: 0, flags: 0, ...message,
		};
	}

	function receive(type: number, data: object, options: { userId?: string, inDM?: boolean, external?: 'guild' | 'group', roles?: string[], message?: object, permissions?: string, appPermissions?: string } = {}) {
		const { userId = ALICE, inDM = false, external, roles = [], message, permissions = MEMBER_PERMISSIONS, appPermissions = ALL_PERMISSIONS } = options;
		const id = createId();
		let interaction: any;
		client.once('interactionCreate', received => { interaction = received; });
		internals.actions.InteractionCreate.handle({
			id, application_id: BOT, token: `token-${ id }`, version: 1, type, data, locale: 'en-US', entitlements: [], authorizing_integration_owners: {},
			app_permissions: appPermissions, attachment_size_limit: 1000,
			...(external === 'group'
				? { user: user(userId), channel: { id: '100000000000000007', type: 3 }, channel_id: '100000000000000007', context: 2 }
				: inDM
					? { user: user(userId), channel: { id: DM_CHANNEL, type: 1, recipients: [user(userId)] }, channel_id: DM_CHANNEL, context: 1 }
					: { guild_id: external ? '100000000000000008' : GUILD, member: { user: user(userId), roles, permissions, flags: 0, joined_at: new Date().toISOString() }, channel: { id: CHANNEL, type: 0 }, channel_id: CHANNEL, context: 0 }),
			...(message && { message: createMessage(createId(), message) }),
		});
		return interaction;
	}

	return {
		client, requests, state,
		command: (name: string, options: object[], context?: Parameters<typeof receive>[2], resolved?: object) => receive(2, { id: '1', type: 1, name, options, resolved }, context),
		messageCommand: (name: string, message: { id: string, content: string }, context?: Parameters<typeof receive>[2]) => receive(2, {
			id: '1', type: 3, name, target_id: message.id, resolved: { messages: { [message.id]: createMessage(message.id, message) } },
		}, context),
		autocomplete: (name: string, option: object) => receive(4, { id: '1', type: 1, name, options: [{ ...option, focused: true }] }),
		button: (customId: string, context?: Parameters<typeof receive>[2]) => receive(3, { component_type: 2, custom_id: customId }, { message: {}, ...context }),
		select: (customId: string, value: string, context?: Parameters<typeof receive>[2]) => receive(3, { component_type: 3, custom_id: customId, values: [value] }, { message: {}, ...context }),
		modal: (customId: string, values: Record<string, string>, context?: Parameters<typeof receive>[2]) => receive(5, {
			custom_id: customId,
			components: Object.entries(values).map(([id, value], i) => ({ type: 18, id: i, component: { type: 4, id: i + 10, custom_id: id, value } })),
		}, context),
	};
}
