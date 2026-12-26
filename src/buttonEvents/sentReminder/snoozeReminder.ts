import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { snoozeModal, whenInputId } from '../../components/modals';
import { asPrivate, updateLayout } from '../../components/layout';
import { getCardView, renderReminderCard } from '../../components/reminderCard';
import { acknowledgeNag, findReminderById } from '../../utils/databaseAcces';
import { CreateReminder } from '../../utils/DBTypes';
import { canUserPostIn } from '../../utils/location';
import { getParseErrorText, resolveTimezone, saveAndConfirm } from '../../utils/reminders';
import { parsePreset } from '../../utils/snooze';
import { parseDate, ParseError } from '../../utils/time';

export async function snoozeReminder(interaction: ButtonInteraction, reminderId: string, preset: string) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await snoozeUntil(interaction, reminderId, parsePreset(preset, timezone));
}

export async function snoozeCustom(interaction: ButtonInteraction, reminderId: string) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await interaction.showModal(snoozeModal(reminderId, timezone));
}

export async function submitSnooze(interaction: ModalSubmitInteraction, [reminderId]: string[]) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await snoozeUntil(interaction, reminderId, parseDate(interaction.fields.getTextInputValue(whenInputId), timezone));
}

/**
 * Creates a new reminder for the user that snoozed, other receivers aren't affected
 */
async function snoozeUntil(interaction: ButtonInteraction | ModalSubmitInteraction, reminderId: string, date: Date | ParseError) {
	if (typeof date === 'string') {
		await interaction.reply({ content: getParseErrorText(date), flags: MessageFlags.Ephemeral });
		return;
	}
	const userId = interaction.user.id;
	const original = await findReminderById(reminderId);
	const isReceiver = original && (original.receiverIds.includes(userId) || original.mention === userId);
	if (!isReceiver) {
		const content = original ? '❌ Only people who were reminded can snooze this.' : '⌛ This reminder is too old to be snoozed.';
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		return;
	}

	const reminder: CreateReminder = {
		_id: interaction.id,
		channelId: original.channelId,
		receiverIds: [userId],
		reminderContent: original.reminderContent,
		reminderDate: date,
		// The user becomes the owner, who is able to change the text
		sendInOriginalChannel: original.sendInOriginalChannel && await canUserPostIn(interaction, original.channelId),
		isComplete: false,
	};
	if (original.guildId !== undefined) reminder.guildId = original.guildId;
	if (original.originChannelId) reminder.originChannelId = original.originChannelId;
	if (original.isPrivate) reminder.isPrivate = true;
	if (original.untilDone) reminder.untilDone = true;
	if (original.messageUrl) reminder.messageUrl = original.messageUrl;

	// Replace the message, unless others still need it or it would reveal a private reminder
	const view = getCardView(interaction);
	const canReplace = view !== 'public' || (original.receiverIds.length === 1 && !original.mention && !original.isPrivate);
	await saveAndConfirm(reminder, async () => {
		if (canReplace && (interaction.isButton() || interaction.isFromMessage())) {
			await updateLayout(interaction, renderReminderCard(reminder, view, userId));
		} else {
			await interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId)));
		}
	});
	// The new reminder replaces the one that's still waiting
	if (original.untilDone) await acknowledgeNag(reminderId, [userId]);
}
