import { BaseInteraction, Client, InteractionContextType } from 'discord.js';
import { getGuildSettings, getUserSettings, updateUserSettings } from './databaseAcces';
import { canPostIn, getPostPermissions, stringify } from './functions';
import { logWarn } from './logHelpers';
import { isPermanentError } from './reminders';

/**
 * If the bot is installed to a user, it can be used in servers and group chats it isn't a member of.
 * It's only able to reply to interactions there, but can't send any messages on its own.
 */
export function isExternal(interaction: BaseInteraction) {
	if (interaction.inGuild()) return !interaction.inCachedGuild();
	// Not a server and not the DM with the bot
	return interaction.channelId !== null && interaction.context === InteractionContextType.PrivateChannel;
}

/**
 * Returns where reminders created by this interaction are sent, which is either the default channel of the server or the current one
 */
export async function getTargetChannel(interaction: BaseInteraction, channelId: string) {
	const settings = interaction.inCachedGuild() ? await getGuildSettings(interaction.guildId) : undefined;
	// Ignore the default channel if it doesn't exist anymore
	const channel = settings?.reminderChannelId ? interaction.guild?.channels.cache.get(settings.reminderChannelId) : undefined;
	const defaultChannelId = channel && canPostIn(channel) ? channel.id : undefined;

	const target: { channelId: string, originChannelId?: string } = { channelId: defaultChannelId ?? channelId };
	if (target.channelId !== channelId) target.originChannelId = channelId;
	return { settings, isDefaultChannel: defaultChannelId !== undefined, target };
}

/**
 * Checks if a user is allowed to write in a channel themselves.
 * Otherwise they could use reminders to post in channels they are only able to read.
 * @param userId who to check, if it isn't the user of the interaction
 */
export async function canUserPostIn(interaction: BaseInteraction, channelId: string, userId = interaction.user.id) {
	if (channelId === interaction.channelId && !interaction.inGuild()) return true;
	try {
		const channel = await interaction.client.channels.fetch(channelId);
		if (!channel) return false;
		if (channel.isDMBased()) return true;
		// The admins decided that all reminders are sent there
		if ((await getGuildSettings(channel.guildId)).reminderChannelId === channelId) return true;

		const required = getPostPermissions(channel);
		if (channelId === interaction.channelId && userId === interaction.user.id) return Boolean(interaction.memberPermissions?.has(required));
		// Cached members might be outdated, because the bot doesn't receive changes of their roles
		const member = await channel.guild.members.fetch({ user: userId, force: true });
		return channel.permissionsFor(member).has(required);
	} catch (err) {
		if (isPermanentError(err)) return false;
		throw err;
	}
}

/**
 * Checks if the bot is able to send DMs to a user. Only knowing that once a reminder is due would be too late.
 */
export async function canReachViaDM(client: Client, userId: string) {
	const settings = await getUserSettings(userId);
	if (settings?.canReceiveDMs) return true;
	try {
		await client.users.send(userId, '👋 Hi! This is where I\'ll send your reminders.');
	} catch (err) {
		logWarn(`msg="can't send DMs to user" error="${ stringify(err) }"`);
		if (isPermanentError(err)) return false;
		throw err;
	}
	await updateUserSettings(userId, { canReceiveDMs: true });
	return true;
}

export const unreachableText = '❌ I can\'t send you direct messages, so I couldn\'t remind you. Allow direct messages, or add me to a server you\'re in, then try again.';
