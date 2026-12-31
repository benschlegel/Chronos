import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { buttonRow, snoozeButtons } from '../../components/buttons';
import { snoozeModal, whenInputId } from '../../components/modals';
import { asPrivate, createContainer, layoutMessage, reminderHeading, textBlock, updateLayout } from '../../components/layout';
import { getCardView, renderReminderCard } from '../../components/reminderCard';
import { acknowledgeNag, findReminderById } from '../../utils/databaseAcces';
import { CreateReminder } from '../../utils/DBTypes';
import { canUserPostIn } from '../../utils/location';
import { hasTooManyReminders, renderParseError, resolveTimezone, saveAndConfirm, tooManyText } from '../../utils/reminders';
import { getSnoozePresets, parsePreset } from '../../utils/snooze';
import { parseDate, ParseError } from '../../utils/time';

export async function snoozeReminder(interaction: ButtonInteraction, reminderId: string, preset: string) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await snoozeUntil(interaction, reminderId, parsePreset(preset, timezone));
}

// also works for those who left or stopped being mentioned since the message was sent
function wasReminded(interaction: ButtonInteraction | ModalSubmitInteraction) {
	if (!interaction.isButton() && !interaction.isFromMessage()) return false;
	// private messages with snooze buttons are only shown to those who were reminded
	return getCardView(interaction) === 'private' || interaction.message.mentions.users.has(interaction.user.id);
}

async function findSnoozable(interaction: ButtonInteraction | ModalSubmitInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (reminder && (reminder.receiverIds.includes(userId) || reminder.mention === userId || (reminder.sendInOriginalChannel && wasReminded(interaction)))) return reminder;

	const content = reminder ? '❌ Only people who were reminded can snooze this.' : '⌛ This reminder is too old to be snoozed.';
	await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	return undefined;
}

export async function openSnoozeMenu(interaction: ButtonInteraction, reminderId: string) {
	const reminder = await findSnoozable(interaction, reminderId);
	if (!reminder) return;
	const container = createContainer().addTextDisplayComponents(textBlock(reminderHeading('💤', reminder.reminderContent)), textBlock('Remind me again in:'));
	await interaction.reply(asPrivate(layoutMessage(container, [buttonRow(...snoozeButtons(reminderId, await getSnoozePresets([interaction.user.id])))])));
}

export async function snoozeCustom(interaction: ButtonInteraction, reminderId: string) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await interaction.showModal(snoozeModal(reminderId, timezone));
}

export async function submitSnooze(interaction: ModalSubmitInteraction, [reminderId]: string[]) {
	const { timezone } = await resolveTimezone(interaction.user.id);
	await snoozeUntil(interaction, reminderId, parseDate(interaction.fields.getTextInputValue(whenInputId), timezone));
}

async function snoozeUntil(interaction: ButtonInteraction | ModalSubmitInteraction, reminderId: string, date: Date | ParseError) {
	if (typeof date === 'string') {
		await interaction.reply({ ...renderParseError(date), flags: MessageFlags.Ephemeral });
		return;
	}
	const userId = interaction.user.id;
	const original = await findSnoozable(interaction, reminderId);
	if (!original) return;
	if (await hasTooManyReminders(userId)) {
		await interaction.reply({ content: tooManyText, flags: MessageFlags.Ephemeral });
		return;
	}

	const reminder: CreateReminder = {
		_id: interaction.id,
		channelId: original.channelId,
		receiverIds: [userId],
		reminderContent: original.reminderContent,
		reminderDate: date,
		sendInOriginalChannel: original.sendInOriginalChannel && !original.isModerated && await canUserPostIn(interaction, original.channelId),
		isComplete: false,
	};
	if (original.guildId !== undefined) reminder.guildId = original.guildId;
	if (original.originChannelId) reminder.originChannelId = original.originChannelId;
	if (original.isPrivate) reminder.isPrivate = true;
	if (original.untilDone) reminder.untilDone = true;
	if (original.messageUrl) reminder.messageUrl = original.messageUrl;

	const view = getCardView(interaction);
	const canReplace = view !== 'public' || (original.receiverIds.length === 1 && original.receiverIds[0] === userId && !original.mention && !original.isPrivate);
	await saveAndConfirm(reminder, async () => {
		if (canReplace && (interaction.isButton() || interaction.isFromMessage())) {
			await updateLayout(interaction, renderReminderCard(reminder, view, userId));
		} else {
			await interaction.reply(asPrivate(renderReminderCard(reminder, 'private', userId)));
		}
	});
	if (original.untilDone) await acknowledgeNag(reminderId, [userId]);
}
