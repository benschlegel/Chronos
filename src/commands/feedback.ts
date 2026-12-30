import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags, ModalSubmitInteraction, SlashCommandBuilder } from 'discord.js';
import { feedbackInputId, feedbackModal, MAX_FEEDBACK_LENGTH, MIN_FEEDBACK_LENGTH } from '../components/modals';
import { SlashCommand } from '../types';
import { addFeedback, countFeedback } from '../utils/databaseAcces';
import { hoursToMs } from '../utils/functions';
import { logInfo } from '../utils/logHelpers';
import { withInput } from '../utils/reminders';
import { userCommandContexts, userCommandInstalls } from './contexts';

export const MAX_FEEDBACK_PER_DAY = 3;

const optionMessage = 'message';
const limitText = '💌 Thanks for all the feedback! That\'s the limit for today, please try again tomorrow.';

// deleted via /privacy, still counts
const deletedFeedback = new Map<string, { amount: number, expiresAt: number }>();

async function countRecentFeedback(userId: string) {
	const deleted = deletedFeedback.get(userId);
	const amount = deleted && deleted.expiresAt > Date.now() ? deleted.amount : 0;
	return amount + await countFeedback(userId, new Date(Date.now() - hoursToMs(24)));
}

export async function keepFeedbackLimit(userId: string) {
	const amount = await countRecentFeedback(userId);
	for (const [id, { expiresAt }] of deletedFeedback) {
		if (expiresAt <= Date.now()) deletedFeedback.delete(id);
	}
	if (amount > 0) deletedFeedback.set(userId, { amount, expiresAt: Date.now() + hoursToMs(24) });
}

async function hasReachedLimit(userId: string) {
	return await countRecentFeedback(userId) >= MAX_FEEDBACK_PER_DAY;
}

async function saveFeedback(interaction: ChatInputCommandInteraction | ModalSubmitInteraction, text: string) {
	const userId = interaction.user.id;
	const reply = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
	};
	if (await hasReachedLimit(userId)) return reply(withInput(limitText, text));
	await addFeedback({ _id: interaction.id, userId, text, createdAt: new Date() });
	logInfo(`msg="received feedback" id="${ interaction.id }"`);
	return reply('💌 Thank you, your feedback was sent!');
}

const command: SlashCommand = {
	command: new SlashCommandBuilder()
		.setName('feedback')
		.setDescription('Share an idea or report a problem.')
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls)
		.addStringOption(option =>
			option
				.setName(optionMessage)
				.setDescription('What should be better? Saved together with your user ID')
				.setMinLength(MIN_FEEDBACK_LENGTH)
				.setMaxLength(MAX_FEEDBACK_LENGTH)
				.setRequired(true)),

	async execute(interaction: ChatInputCommandInteraction) {
		logInfo(`command="/feedback" userId="${ interaction.user.id }"`);
		await saveFeedback(interaction, interaction.options.getString(optionMessage, true).trim());
	},
};

export default command;

export async function openFeedback(interaction: ButtonInteraction) {
	if (await hasReachedLimit(interaction.user.id)) {
		await interaction.reply({ content: limitText, flags: MessageFlags.Ephemeral });
		return;
	}
	await interaction.showModal(feedbackModal());
}

export async function submitFeedback(interaction: ModalSubmitInteraction) {
	await saveFeedback(interaction, interaction.fields.getTextInputValue(feedbackInputId).trim());
}
