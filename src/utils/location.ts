import { BaseInteraction, ChannelType, Client, GuildBasedChannel, InteractionContextType, PermissionFlagsBits } from 'discord.js';
import { getGuildSettings, getUserSettings, updateUserSettings } from './databaseAcces';
import { CreateReminder } from './DBTypes';
import { canPostIn, getPostPermissions, stringify } from './functions';
import { logWarn } from './logHelpers';
import { isPermanentError } from './reminders';

export function isExternal(interaction: BaseInteraction) {
	if (interaction.inGuild()) return !interaction.inCachedGuild();
	return interaction.channelId !== null && interaction.context === InteractionContextType.PrivateChannel;
}

export async function getTargetChannel(interaction: BaseInteraction, channelId: string, chosenId?: string) {
	const settings = interaction.inCachedGuild() ? await getGuildSettings(interaction.guildId) : undefined;
	const channel = !chosenId && settings?.reminderChannelId ? interaction.guild?.channels.cache.get(settings.reminderChannelId) : undefined;
	const defaultChannelId = channel && canPostIn(channel) ? channel.id : undefined;

	const target: { channelId: string, originChannelId?: string } = { channelId: chosenId ?? defaultChannelId ?? channelId };
	if (target.channelId !== channelId) target.originChannelId = channelId;
	return { settings, isDefaultChannel: defaultChannelId !== undefined, target };
}

export async function canUserPostIn(interaction: BaseInteraction, channelId: string, userId = interaction.user.id) {
	if (channelId === interaction.channelId && !interaction.inGuild()) return true;
	try {
		const channel = await interaction.client.channels.fetch(channelId);
		if (!channel) return false;
		if (channel.isDMBased()) return true;
		if ((await getGuildSettings(channel.guildId)).reminderChannelId === channelId) return true;

		const required = getPostPermissions(channel);
		if (channelId === interaction.channelId && userId === interaction.user.id) return Boolean(interaction.memberPermissions?.has(required));
		// cached roles can be outdated
		const member = await channel.guild.members.fetch({ user: userId, force: true });
		return channel.permissionsFor(member).has(required);
	} catch (err) {
		if (isPermanentError(err)) return false;
		throw err;
	}
}

const MODERATOR_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages];

function canModerateChannel(interaction: BaseInteraction<'cached'>, channel: GuildBasedChannel) {
	// permissions of threads are those of the parent channel, even if the thread isn't visible
	const isHidden = channel.type === ChannelType.PrivateThread && channel.id !== interaction.channelId;
	const required = isHidden ? [...MODERATOR_PERMISSIONS, PermissionFlagsBits.ManageThreads] : MODERATOR_PERMISSIONS;
	return Boolean(channel.permissionsFor(interaction.member)?.has(required));
}

export function getModeratedChannels(interaction: BaseInteraction) {
	if (!interaction.inCachedGuild()) return [];
	return interaction.guild.channels.cache.filter(channel => canModerateChannel(interaction, channel)).map(({ id }) => id);
}

export function canModerate(interaction: BaseInteraction, { channelId, sendInOriginalChannel, isComplete, nag }: CreateReminder) {
	const isActive = !isComplete || nag !== undefined;
	if (!sendInOriginalChannel || !isActive || !interaction.inCachedGuild()) return false;
	if (channelId === interaction.channelId) return interaction.memberPermissions.has(MODERATOR_PERMISSIONS);
	const channel = interaction.guild.channels.cache.get(channelId);
	return channel !== undefined && canModerateChannel(interaction, channel);
}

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
