import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags, ModalSubmitInteraction, SlashCommandBuilder } from 'discord.js';
import { buttonRow, settingsButton } from '../components/buttons';
import { asPrivate, createContainer, layoutMessage, textBlock, updateLayout } from '../components/layout';
import { snoozePresetsModal, summaryModal, summaryInputId, timezoneInputId, timezoneModal } from '../components/modals';
import { getCardView } from '../components/reminderCard';
import { EditableSetting, renderSettings, SettingToggle, timezoneSelect } from '../components/settings';
import { SlashCommand } from '../types';
import { disableSummary, getUserSettings, updateUserSettings } from '../utils/databaseAcces';
import { canReachViaDM, unreachableText } from '../utils/location';
import { logInfo } from '../utils/logHelpers';
import { resolveTimezone } from '../utils/reminders';
import { getSnoozePresets } from '../utils/snooze';
import { formatClock, parseTimeOfDay } from '../utils/time';
import { findTimezone, searchTimezones } from '../utils/timezones';
import { userCommandContexts, userCommandInstalls } from './contexts';
import { enableSummary, invalidTimeText } from './dailySummary';
import { changeTimezone, unknownTimezoneText } from './timezone';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('settings')
		.setDescription('Change your timezone, snooze buttons, daily summary and defaults.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls),

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		logInfo(`command="/settings" userId="${ userId }"`);
		await interaction.reply(asPrivate(await renderSettings(userId)));
	},
};

export default command;

export async function openSettings(interaction: ButtonInteraction) {
	const settings = await renderSettings(interaction.user.id);
	if (getCardView(interaction) === 'private') {
		await updateLayout(interaction, settings);
	} else {
		await interaction.reply(asPrivate(settings));
	}
}

export async function toggleSetting(interaction: ButtonInteraction, key: string, value: string) {
	const userId = interaction.user.id;
	await updateUserSettings(userId, { [key as SettingToggle]: value === 'on' });
	await updateLayout(interaction, await renderSettings(userId));
}

export async function editSetting(interaction: ButtonInteraction, setting: string) {
	const userId = interaction.user.id;
	const modals: Record<EditableSetting, () => Promise<ReturnType<typeof timezoneModal>>> = {
		timezone: async () => timezoneModal(),
		snooze: async () => snoozePresetsModal((await getSnoozePresets([userId])).map(({ label }) => label)),
		summary: async () => {
			const [{ timezone, is12Hour }, settings] = await Promise.all([resolveTimezone(userId), getUserSettings(userId)]);
			return summaryModal(settings?.summary && formatClock(settings.summary.nextAt, timezone, is12Hour));
		},
	};
	await interaction.showModal(await modals[setting as EditableSetting]());
}

export async function submitTimezone(interaction: ModalSubmitInteraction) {
	if (!interaction.isFromMessage()) return;
	const userId = interaction.user.id;
	const input = interaction.fields.getTextInputValue(timezoneInputId);
	const timezone = findTimezone(input);
	if (timezone) {
		await updateLayout(interaction, await changeTimezone(userId, timezone));
		return;
	}
	const matches = searchTimezones(input);
	if (matches.length === 0) {
		await interaction.reply({ content: unknownTimezoneText, flags: MessageFlags.Ephemeral });
		return;
	}
	const { is12Hour } = await resolveTimezone(userId);
	await updateLayout(interaction, layoutMessage(
		createContainer().addTextDisplayComponents(textBlock('### 🌍 Which one is yours?')),
		[timezoneSelect(matches, is12Hour), buttonRow(settingsButton())],
	));
}

export async function submitSummary(interaction: ModalSubmitInteraction) {
	if (!interaction.isFromMessage()) return;
	const userId = interaction.user.id;
	const input = interaction.fields.getTextInputValue(summaryInputId).trim();
	const timeOfDay = parseTimeOfDay(input);
	const fail = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};
	if (!input) {
		await disableSummary(userId);
	} else {
		if (!timeOfDay) return fail(invalidTimeText);
		if (!await canReachViaDM(interaction.client, userId)) return fail(unreachableText);
		await enableSummary(userId, timeOfDay);
	}
	await updateLayout(interaction, await renderSettings(userId));
}
