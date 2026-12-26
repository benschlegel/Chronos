import { BaseInteraction, MessageFlags, MessageFlagsBitField, TimestampStyles, time } from 'discord.js';
import { CreateReminder } from '../utils/DBTypes';
import { truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { addRemindeeButton, buttonRow, cancelButton, editButton, listPageButton, refreshButton, restoreButton, skipButton, toggleDeliveryButton, toggleUntilDoneButton } from './buttons';
import { createContainer, layoutMessage, textBlock } from './layout';

/**
 * public: message in a channel, everyone can use the buttons
 * private: only visible to a single user
 * dm: direct message with the bot
 */
export type CardView = 'public' | 'private' | 'dm';

export function getCardView(interaction: BaseInteraction): CardView {
	if (interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())) {
		// The message isn't parsed by discord.js if the bot isn't a member of the server
		const flags = new MessageFlagsBitField(interaction.message.flags ?? 0);
		if (flags.has(MessageFlags.Ephemeral)) return 'private';
	}
	return interaction.inGuild() ? 'public' : 'dm';
}

/**
 * Creates the message that is used to view and manage a reminder
 * @param viewerId user the message is for, only relevant for private messages
 * @param timezoneHint timezone to display, if the user hasn't picked one yet
 */
export function renderReminderCard(reminder: CreateReminder, view: CardView, viewerId?: string, timezoneHint?: string) {
	const [ownerId] = reminder.receiverIds;
	const lines: string[] = [];
	if (reminder.isCanceled) {
		lines.push('**Canceled** – you won\'t be reminded of this.');
	} else {
		lines.push(
			`📅 ${ time(reminder.reminderDate, TimestampStyles.LongDateTime) } · ${ time(reminder.reminderDate, TimestampStyles.RelativeTime) }`,
			`📬 ${ reminder.sendInOriginalChannel ? `In <#${ reminder.channelId }>` : 'Via DM' }`,
		);
		if (reminder.recurrence) lines.push(`🔁 Repeats ${ formatRecurrence(reminder.recurrence) }`);
		if (reminder.untilDone) lines.push('🔔 Reminds again until it\'s done');
		if (view !== 'dm') lines.push(`👥 ${ truncate(reminder.receiverIds.map(id => `<@${ id }>`).join(' '), 1200) }`);
		if (reminder.messageUrl) lines.push(`🔗 [Jump to message](${ reminder.messageUrl })`);
	}

	const container = createContainer().addTextDisplayComponents(
		textBlock(`### ${ reminder.isCanceled ? '✕' : '⏳' } ${ truncate(reminder.reminderContent || 'Reminder', 1500) }`),
		textBlock(lines.join('\n')),
	);
	if (timezoneHint) container.addTextDisplayComponents(textBlock(`-# Using ${ timezoneHint } time. Wrong? Use /timezone`));
	return layoutMessage(container, getCardButtons(reminder, view, viewerId === ownerId));
}

function getCardButtons(reminder: CreateReminder, view: CardView, isOwner: boolean) {
	const id = reminder._id;
	const allRemindersButton = listPageButton(1, 'all').setEmoji('📚').setLabel('All reminders');

	if (reminder.isCanceled) {
		return [view === 'private' ? buttonRow(restoreButton(id), allRemindersButton) : buttonRow(restoreButton(id))];
	}

	// Reminders created in DMs can't be sent anywhere else
	const canToggle = reminder.guildId !== null;
	const toggle = canToggle ? [toggleDeliveryButton(id, reminder.sendInOriginalChannel)] : [];

	const untilDone = toggleUntilDoneButton(id, Boolean(reminder.untilDone));
	const skip = reminder.recurrence ? [skipButton(reminder)] : [];

	switch (view) {
	case 'public':
		return [
			buttonRow(addRemindeeButton(id), editButton(id), ...toggle),
			buttonRow(untilDone, ...skip, cancelButton(id, 'Cancel / leave'), refreshButton(id)),
		];
	case 'private':
		if (!isOwner) return [buttonRow(cancelButton(id, 'Leave reminder'), allRemindersButton)];
		return [buttonRow(editButton(id), ...toggle, untilDone, ...skip), buttonRow(cancelButton(id, 'Cancel reminder'), allRemindersButton)];
	case 'dm':
		return [buttonRow(editButton(id), ...toggle, untilDone, ...skip), buttonRow(cancelButton(id, 'Cancel reminder'))];
	}
}
