import { ApplicationCommandType, ContextMenuCommandBuilder, MessageContextMenuCommandInteraction, ModalSubmitInteraction, MessageFlags, messageLink } from 'discord.js';
import { asPrivate } from '../components/layout';
import { contentInputId, remindMessageModal, whenInputId } from '../components/modals';
import { renderReminderCard } from '../components/reminderCard';
import { welcomeUser } from '../components/welcome';
import { promNumRequests } from '../monitoring/prometheus';
import { MessageCommand } from '../types';
import { getUserSettings } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { canReachViaDM, getTargetChannel, isExternal, unreachableText } from '../utils/location';
import { logInfo } from '../utils/logHelpers';
import { hasTooManyReminders, renderParseError, resolveTimezone, saveAndConfirm, tooManyText } from '../utils/reminders';
import { parseReminder } from '../utils/time';
import { userCommandContexts, userCommandInstalls } from './contexts';

const command: MessageCommand = {
	command: new ContextMenuCommandBuilder()
		.setName('Remind me about this')
		.setType(ApplicationCommandType.Message)
		.setContexts(userCommandContexts)
		.setIntegrationTypes(userCommandInstalls),

	async execute(interaction: MessageContextMenuCommandInteraction) {
		const message = interaction.targetMessage;
		const { timezone } = await resolveTimezone(interaction.user.id);
		const content = message.cleanContent || message.content || `${ message.attachments.first()?.name ?? 'Message' } from ${ message.author.displayName }`;
		await interaction.showModal(remindMessageModal(interaction.channelId, message.id, content, timezone));
	},
};

export default command;

export async function submitRemindMessage(interaction: ModalSubmitInteraction, [channelId, messageId]: string[]) {
	const userId = interaction.user.id;
	promNumRequests.inc({ remindme: 1 });
	logInfo(`command="Remind me about this" userId="${ userId }"`);

	const { timezone, timezoneHint } = await resolveTimezone(userId);
	const { reminder: parsed, error } = parseReminder(interaction.fields.getTextInputValue(whenInputId), timezone);
	if (error !== undefined) {
		await interaction.reply({ ...renderParseError(error), flags: MessageFlags.Ephemeral });
		return;
	}
	if (await hasTooManyReminders(userId)) {
		await interaction.reply({ content: tooManyText, flags: MessageFlags.Ephemeral });
		return;
	}
	const external = isExternal(interaction);
	if (external && !await canReachViaDM(interaction.client, userId)) {
		await interaction.reply({ content: unreachableText, flags: MessageFlags.Ephemeral });
		return;
	}

	const { target } = await getTargetChannel(interaction, channelId);
	const reminder: CreateReminder = {
		_id: interaction.id,
		...target,
		guildId: external ? null : interaction.guildId,
		receiverIds: [userId],
		...parsed,
		reminderContent: interaction.fields.getTextInputValue(contentInputId).trim(),
		sendInOriginalChannel: false,
		isComplete: false,
		isPrivate: true,
		messageUrl: interaction.guildId ? messageLink(channelId, messageId, interaction.guildId) : messageLink(channelId, messageId),
	};

	if ((await getUserSettings(userId))?.isUntilDoneByDefault) reminder.untilDone = true;

	await saveAndConfirm(reminder, () => interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId, timezoneHint))));
	await welcomeUser(userId, timezoneHint, welcome => interaction.followUp(asPrivate(welcome)));
}
