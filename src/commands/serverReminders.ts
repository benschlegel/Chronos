import { ApplicationIntegrationType, BaseInteraction, ButtonInteraction, ChatInputCommandInteraction, InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { asPrivate, updateLayout } from '../components/layout';
import { renderServerReminders } from '../components/serverReminders';
import { SlashCommand } from '../types';
import { getModeratedChannels } from '../utils/location';
import { logInfo } from '../utils/logHelpers';

const render = (interaction: BaseInteraction, page: number) => renderServerReminders(getModeratedChannels(interaction), page);

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('server-reminders')
		.setDescription('Show and cancel reminders in the channels you moderate (only visible to you).')
		.setContexts(InteractionContextType.Guild)
		.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

	async execute(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			await interaction.reply({ content: '❌ This only works in servers I\'m a member of.', flags: MessageFlags.Ephemeral });
			return;
		}
		logInfo(`command="/server-reminders" guildId="${ interaction.guildId }"`);
		await interaction.reply(asPrivate(await render(interaction, 1)));
	},
};

export default command;

export async function showServerPage(interaction: ButtonInteraction, page: string) {
	await updateLayout(interaction, await render(interaction, Number(page) || 1));
}
