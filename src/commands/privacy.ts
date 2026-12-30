import { ButtonInteraction, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { buttonRow, confirmDeleteDataButton, deleteDataButton, privacyButton, wikiButton } from '../components/buttons';
import { asPrivate, createContainer, layoutMessage, noticeMessage, textBlock, updateLayout } from '../components/layout';
import { forgetUser } from '../monitoring/prometheus';
import { SlashCommand } from '../types';
import { deleteUserData, getUserData } from '../utils/databaseAcces';
import { logInfo } from '../utils/logHelpers';
import { userCommandContexts, userCommandInstalls } from './contexts';
import { keepFeedbackLimit } from './feedback';

const plural = (amount: number, name: string) => `${ amount } ${ name }${ amount === 1 ? '' : 's' }`;

async function renderPrivacy(userId: string) {
	const { reminders, joined, feedback, settings } = await getUserData(userId);
	const stored = [
		reminders > 0 && `⏰ ${ plural(reminders, 'reminder') }, including those that were done in the last 7 days`,
		joined > 0 && `👥 ${ plural(joined, 'reminder') } of others that you take part in`,
		settings?.timezone && `🌍 Your timezone, ${ settings.timezone }`,
		settings?.snoozePresets?.length && `💤 Your snooze buttons, ${ settings.snoozePresets.map(preset => `\`${ preset }\``).join(', ') }`,
		settings?.summary && '🗞️ When to send your daily summary',
		(settings?.is12Hour !== undefined || settings?.isPrivateByDefault !== undefined || settings?.isUntilDoneByDefault !== undefined) && '⚙️ What you chose in `/settings`',
		feedback > 0 && `💌 ${ plural(feedback, 'message') } you sent as feedback`,
		'👤 Your user ID, but not your name or email address',
	].filter(Boolean);
	return layoutMessage(createContainer().addTextDisplayComponents(textBlock([
		'### 🔒 What is known about you',
		...stored,
		'-# Only used to send reminders to you and estimate user count. I can\'t read the messages in your servers.',
	].join('\n'))), [buttonRow(wikiButton('privacy', 'Read more'), deleteDataButton())]);
}

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('privacy')
		.setDescription('See what I store about you.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls),

	async execute(interaction: ChatInputCommandInteraction) {
		const userId = interaction.user.id;
		logInfo(`command="/privacy" userId="${ userId }"`);
		await interaction.reply(asPrivate(await renderPrivacy(userId)));
	},
};

export default command;

export async function openPrivacy(interaction: ButtonInteraction) {
	await updateLayout(interaction, await renderPrivacy(interaction.user.id));
}

export async function deleteData(interaction: ButtonInteraction, step: string) {
	const userId = interaction.user.id;
	if (step !== 'confirm') {
		const { shared, joined } = await getUserData(userId);
		await updateLayout(interaction, layoutMessage(createContainer().addTextDisplayComponents(textBlock([
			'### 🗑️ Delete everything?',
			'Your reminders, settings and feedback are deleted immediately, and **you won\'t be reminded of anything anymore**.',
			shared > 0 && `👥 ${ plural(shared, 'reminder') } you share with others will be kept for them, and handed over to the next person who joined.`,
			joined > 0 && `👋 You'll be removed from ${ plural(joined, 'reminder') } of others.`,
			'This can\'t be undone.',
		].filter(Boolean).join('\n'))), [buttonRow(confirmDeleteDataButton(), privacyButton('Keep my data'))]));
		return;
	}
	await keepFeedbackLimit(userId);
	await deleteUserData(userId);
	forgetUser(userId);
	logInfo('msg="deleted data of a user"');
	await updateLayout(interaction, noticeMessage('✅ Your data is deleted. You can start over at any time with `/remindme`.'));
}
