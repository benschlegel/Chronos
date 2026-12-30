import { ApplicationIntegrationType, ChannelType, ChatInputCommandInteraction, InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { buttonRow, wikiButton } from '../components/buttons';
import { SlashCommand } from '../types';
import { getGuildSettings, updateGuildSettings } from '../utils/databaseAcces';
import { GuildSettings, RoleMentionPolicy } from '../utils/DBTypes';
import { canPostIn } from '../utils/functions';
import { logInfo } from '../utils/logHelpers';

const optionChannel = 'channel';
const optionPolicy = 'allowed';
const optionRole = 'role';

function describe({ reminderChannelId, roleMentions, mentionRoleId }: GuildSettings) {
	const mentions = roleMentions === 'nobody' ? 'nobody' : 'members who are allowed to in Discord';
	return [
		'### ⚙️ Server settings',
		`📢 **Channel:** reminders are sent ${ reminderChannelId ? `in <#${ reminderChannelId }>` : 'where they were created' }`,
		`🔔 **Role mentions:** ${ mentions }${ mentionRoleId ? ` and everyone with <@&${ mentionRoleId }>` : '' }`,
		'-# Reminders are sent via DM, unless someone chooses to send them in the channel.',
	].join('\n');
}

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('server-settings')
		.setDescription('Change how reminders work in this server.')
		.setContexts(InteractionContextType.Guild)
		.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
		.addSubcommand(subcommand => subcommand
			.setName('show')
			.setDescription('Show the current settings.'))
		.addSubcommand(subcommand => subcommand
			.setName('channel')
			.setDescription('Choose where new reminders for a channel are sent.')
			.addChannelOption(option => option
				.setName(optionChannel)
				.setDescription('Leave empty to send reminders where they were created')
				.addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
		.addSubcommand(subcommand => subcommand
			.setName('role-mentions')
			.setDescription('Choose who can mention roles in reminders.')
			.addStringOption(option => option
				.setName(optionPolicy)
				.setDescription('Who can mention roles')
				.setRequired(true)
				.addChoices(
					{ name: 'Same as in Discord', value: 'permission' satisfies RoleMentionPolicy },
					{ name: 'Nobody', value: 'nobody' satisfies RoleMentionPolicy },
				))
			.addRoleOption(option => option
				.setName(optionRole)
				.setDescription('Members with this role can always mention roles (except @everyone)'))),

	async execute(interaction: ChatInputCommandInteraction) {
		const reply = async (content: string) => {
			await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
		};
		if (!interaction.inCachedGuild()) return reply('❌ This only works in servers I\'m a member of.');
		if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) return reply('❌ You need the "Manage Server" permission.');

		const { guildId } = interaction;
		const subcommand = interaction.options.getSubcommand();
		logInfo(`command="/server-settings ${ subcommand }" guildId="${ guildId }"`);

		if (subcommand === 'channel') {
			const channel = interaction.options.getChannel(optionChannel);
			if (channel && !canPostIn(channel)) return reply(`❌ I'm not allowed to send messages in <#${ channel.id }>.`);
			await updateGuildSettings(guildId, { reminderChannelId: channel?.id });
		} else if (subcommand === 'role-mentions') {
			await updateGuildSettings(guildId, {
				roleMentions: interaction.options.getString(optionPolicy, true) as RoleMentionPolicy,
				mentionRoleId: interaction.options.getRole(optionRole)?.id,
			});
		}
		await interaction.reply({ content: describe(await getGuildSettings(guildId)), components: [buttonRow(wikiButton('admins', 'Guide for admins'))], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
	},
};

export default command;
