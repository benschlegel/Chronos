import { AutocompleteInteraction, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder, StringSelectMenuInteraction } from 'discord.js';
import { updateLayout, noticeMessage } from '../components/layout';
import { SlashCommand } from '../types';
import { getUserSettings, updateUserSettings } from '../utils/databaseAcces';
import { logInfo } from '../utils/logHelpers';
import { resolveTimezone } from '../utils/reminders';
import { getNextSummaryDate } from '../utils/summary';
import { formatClock, isValidTimezone, searchTimezones } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

const optionTimezone = 'timezone';

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('timezone')
		.setDescription('Show or change the timezone used for your reminders.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addStringOption(option =>
			option
				.setName(optionTimezone)
				.setDescription('Search for a city close to you (e.g. "vienna")')
				.setAutocomplete(true)
				.setRequired(false)),

	async autocomplete(interaction: AutocompleteInteraction) {
		const now = new Date();
		await interaction.respond(searchTimezones(interaction.options.getFocused())
			.map(timezone => ({ name: `${ timezone.replaceAll('_', ' ') } (${ formatClock(now, timezone) })`, value: timezone })));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		logInfo(`command="/timezone" userId="${ userId }"`);
		const reply = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

		const input = interaction.options.getString(optionTimezone);
		if (!input) {
			const { timezone } = await resolveTimezone(userId);
			await reply(`🌍 Your timezone is **${ timezone }**, where it's ${ formatClock(new Date(), timezone) }. Use \`/timezone\` with a city to change it.`);
			return;
		}

		// Accept inputs like "vienna", in case the user didn't pick a suggestion
		const matches = searchTimezones(input);
		const timezone = isValidTimezone(input) ? input : matches.length === 1 ? matches[0] : undefined;
		if (!timezone) {
			await reply('❌ I don\'t know this timezone, please pick one of the suggestions while typing.');
			return;
		}

		await reply(await changeTimezone(userId, timezone));
	},
};

export default command;

async function changeTimezone(userId: string, timezone: string) {
	// Keep the daily summary at the same time of the day
	const summary = (await getUserSettings(userId))?.summary;
	await updateUserSettings(userId, {
		timezone,
		...(summary && { summary: { ...summary, nextAt: getNextSummaryDate(summary.hour, summary.minute, timezone) } }),
	});
	return `✅ Your timezone is now **${ timezone }**, where it's ${ formatClock(new Date(), timezone) }. Existing reminders stay as they are.`;
}

export async function selectTimezone(interaction: StringSelectMenuInteraction) {
	await updateLayout(interaction, noticeMessage(await changeTimezone(interaction.user.id, interaction.values[0])));
}
