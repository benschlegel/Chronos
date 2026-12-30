import { ChatInputCommandInteraction, MessageFlags, ModalSubmitInteraction, SlashCommandBuilder } from 'discord.js';
import { presetInputIds, snoozePresetsModal } from '../components/modals';
import { updateLayout } from '../components/layout';
import { renderSettings } from '../components/settings';
import { SlashCommand } from '../types';
import { updateUserSettings } from '../utils/databaseAcces';
import { logInfo } from '../utils/logHelpers';
import { resolveTimezone } from '../utils/reminders';
import { DEFAULT_SNOOZE_PRESETS, getSnoozePresets } from '../utils/snooze';
import { parseDate } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('snooze-presets')
		.setDescription('Choose your own snooze buttons, e.g. "tomorrow morning".')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls),

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		logInfo(`command="/snooze-presets" userId="${ userId }"`);
		const presets = await getSnoozePresets([userId]);
		await interaction.showModal(snoozePresetsModal(presets.map(({ label }) => label)));
	},
};

export default command;

export async function submitSnoozePresets(interaction: ModalSubmitInteraction) {
	const userId = interaction.user.id;
	const { timezone } = await resolveTimezone(userId);
	const texts = presetInputIds.map(id => interaction.fields.getTextInputValue(id).trim().replace(/\s+/g, ' ')).filter(Boolean);
	const presets = [...new Map(texts.map(text => [text.toLowerCase(), text])).values()];

	const invalid = presets.find(text => parseDate(text, timezone) === 'no-date');
	if (invalid !== undefined) {
		await interaction.reply({ content: `🤔 I don't understand \`${ invalid.replaceAll('`', '') }\`. Try something like \`30 min\`, \`tomorrow morning\` or \`monday at 9am\`.`, flags: MessageFlags.Ephemeral });
		return;
	}

	const isDefault = presets.length === 0 || presets.join() === DEFAULT_SNOOZE_PRESETS.map(({ label }) => label).join();
	await updateUserSettings(userId, { snoozePresets: isDefault ? [] : presets });
	if (interaction.isFromMessage()) {
		await updateLayout(interaction, await renderSettings(userId));
		return;
	}
	const labels = isDefault ? DEFAULT_SNOOZE_PRESETS.map(({ label }) => label) : presets;
	await interaction.reply({
		content: `✅ Your snooze buttons: ${ labels.map(label => `**${ label }**`).join(' · ') }\n-# Used for new reminder messages that are only for you.`,
		flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] },
	});
}
