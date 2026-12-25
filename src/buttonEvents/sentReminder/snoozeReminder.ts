import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { snoozeModal, whenInputId } from '../../components/modals';
import { getCardView, renderReminderCard } from '../../components/reminderCard';
import { findReminderById } from '../../utils/databaseAcces';
import { CreateReminder } from '../../utils/DBTypes';
import { minutesToMs } from '../../utils/functions';
import { canUserPostIn } from '../../utils/location';
import { getParseErrorText, resolveTimezone, saveAndConfirm } from '../../utils/reminders';
import { parseDate } from '../../utils/time';

export async function snoozeReminder(interaction: ButtonInteraction, reminderId: string, minutes: string) {
	await snoozeUntil(interaction, reminderId, new Date(Date.now() + minutesToMs(Number(minutes))));
}

export async function snoozeCustom(interaction: ButtonInteraction, reminderId: string) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await interaction.showModal(snoozeModal(reminderId, timezone));
}

export async function submitSnooze(interaction: ModalSubmitInteraction, [reminderId]: string[]) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	const date = parseDate(interaction.fields.getTextInputValue(whenInputId), timezone);
	if (typeof date === 'string') {
		await interaction.reply({ content: getParseErrorText(date), flags: MessageFlags.Ephemeral });
		return;
	}
	await snoozeUntil(interaction, reminderId, date);
}

/**
 * Creates a new reminder for the user that snoozed, other receivers aren't affected
 */
async function snoozeUntil(interaction: ButtonInteraction | ModalSubmitInteraction, reminderId: string, date: Date) {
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
	if (original.messageUrl) reminder.messageUrl = original.messageUrl;

	// Replace the message, unless others still need it or it would reveal a private reminder
	const canReplace = !interaction.inGuild() || (original.receiverIds.length === 1 && !original.mention && !original.isPrivate);
	await saveAndConfirm(reminder, async () => {
		if (canReplace && (interaction.isButton() || interaction.isFromMessage())) {
			await interaction.update(renderReminderCard(reminder, getCardView(interaction), userId));
		} else {
			await interaction.reply({ ...renderReminderCard(reminder, 'private', userId), flags: MessageFlags.Ephemeral });
		}
	});
}
