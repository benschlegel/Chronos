import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder, TimestampStyles, time } from 'discord.js';
import { SlashCommand } from '../types';
import { disableSummary, updateUserSettings } from '../utils/databaseAcces';
import { canReachViaDM, unreachableText } from '../utils/location';
import { logInfo } from '../utils/logHelpers';
import { TimeOfDay } from '../utils/recurrence';
import { resolveTimezone } from '../utils/reminders';
import { getNextSummaryDate, renderSummary } from '../utils/summary';
import { parseTimeOfDay } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

const optionTime = 'time';

export const invalidTimeText = '🤔 I don\'t understand this time. Try something like `7:30` or `8am`.';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('daily-summary')
		.setDescription('An overview of your upcoming reminders.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addSubcommand(subcommand => subcommand
			.setName('show')
			.setDescription('Show what\'s coming up (only visible to you).'))
		.addSubcommand(subcommand => subcommand
			.setName('enable')
			.setDescription('Get a summary via DM every day.')
			.addStringOption(option => option
				.setName(optionTime)
				.setDescription('When to send it, e.g. "7:30" or "8am" (default: 8am)')
				.setMaxLength(20)))
		.addSubcommand(subcommand => subcommand
			.setName('disable')
			.setDescription('Stop sending the daily summary.')),

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		const subcommand = interaction.options.getSubcommand();
		logInfo(`command="/daily-summary ${ subcommand }" userId="${ userId }"`);

		if (subcommand === 'show') {
			const { message } = await renderSummary(userId, false);
			await interaction.reply({ ...message, flags: MessageFlags.Ephemeral });
			return;
		}
		if (subcommand === 'disable') {
			await replyDisabled(interaction);
			return;
		}

		const reply = async (content: string) => {
			await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		};
		const timeOfDay = parseTimeOfDay(interaction.options.getString(optionTime) ?? '8:00');
		if (!timeOfDay) return reply(invalidTimeText);
		if (!await canReachViaDM(interaction.client, userId)) return reply(unreachableText);

		const { nextAt, timezoneHint } = await enableSummary(userId, timeOfDay);
		const hint = timezoneHint ? `\n-# Using ${ timezoneHint } time. Wrong? Use \`/timezone\`` : '';
		return reply(`✅ You'll get a summary every day at ${ time(nextAt, TimestampStyles.ShortTime) }, unless there's nothing coming up.${ hint }`);
	},
};

export default command;

export async function enableSummary(userId: string, timeOfDay: TimeOfDay) {
	const { timezone, timezoneHint } = await resolveTimezone(userId);
	const nextAt = getNextSummaryDate(timeOfDay.hour, timeOfDay.minute, timezone);
	await updateUserSettings(userId, { summary: { ...timeOfDay, nextAt } });
	return { nextAt, timezoneHint };
}

async function replyDisabled(interaction: ChatInputCommandInteraction | ButtonInteraction) {
	const wasEnabled = await disableSummary(interaction.user.id);
	const content = wasEnabled ? '🔕 You won\'t get a daily summary anymore. Use `/daily-summary enable` to turn it back on.' : '🔕 The daily summary is already turned off.';
	await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function turnOffSummary(interaction: ButtonInteraction) {
	await replyDisabled(interaction);
}
