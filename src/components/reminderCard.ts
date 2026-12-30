import { ActionRowBuilder, BaseInteraction, MessageFlags, MessageFlagsBitField, StringSelectMenuBuilder, TimestampStyles, time } from 'discord.js';
import { SelectCustomID } from '../types';
import { CreateReminder } from '../utils/DBTypes';
import { EARLY_OPTIONS, formatEarly } from '../utils/early';
import { truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { formatTimeUntil } from '../utils/time';
import { addRemindeeButton, buttonRow, cancelButton, editButton, listPageButton, optionsButton, restoreButton, skipButton, toggleDeliveryButton, toggleUntilDoneButton, wikiButton } from './buttons';
import { createContainer, layoutMessage, reminderHeading, textBlock } from './layout';

export type CardView = 'public' | 'private' | 'dm';

export function getCardView(interaction: BaseInteraction): CardView {
	if (interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())) {
		const flags = new MessageFlagsBitField(interaction.message.flags ?? 0);
		if (flags.has(MessageFlags.Ephemeral)) return 'private';
		// opened by writing e.g. "list" in DMs, keeps the way back to the list
		if (!interaction.inGuild() && /"custom_id":"list-/.test(JSON.stringify(interaction.message.components))) return 'private';
	}
	return interaction.inGuild() ? 'public' : 'dm';
}

export function renderReminderCard(reminder: CreateReminder, view: CardView, viewerId?: string, timezoneHint?: string, isExpanded = false) {
	const [ownerId] = reminder.receiverIds;
	const isOwner = viewerId === ownerId;
	const lines: string[] = [];
	if (reminder.isCanceled) {
		lines.push(`**Canceled${ reminder.isModerated ? ' by a moderator' : '' }** – you won't be reminded of this.`);
	} else {
		const remaining = view === 'public' ? time(reminder.reminderDate, TimestampStyles.RelativeTime) : formatTimeUntil(reminder.reminderDate);
		lines.push(
			`📅 ${ time(reminder.reminderDate, TimestampStyles.LongDateTime) } · ${ remaining }`,
			`📬 ${ reminder.sendInOriginalChannel ? `In <#${ reminder.channelId }>` : 'Via DM' }`,
		);
		if (reminder.recurrence) lines.push(`🔁 Repeats ${ formatRecurrence(reminder.recurrence) }`);
		if (reminder.earlyMinutes) lines.push(`⏱️ Also reminds ${ formatEarly(reminder.earlyMinutes) }`);
		if (reminder.untilDone) lines.push('🔔 Reminds again until it\'s done');
		const isOnlyForViewer = view !== 'public' && isOwner && reminder.receiverIds.length === 1;
		if (view !== 'dm' && !isOnlyForViewer) lines.push(`👥 ${ truncate(reminder.receiverIds.map(id => `<@${ id }>`).join(' '), 1200) }`);
		if (reminder.messageUrl) lines.push(`🔗 [Jump to message](${ reminder.messageUrl })`);
	}

	const container = createContainer().addTextDisplayComponents(
		textBlock(reminderHeading(reminder.isCanceled ? '✕' : '⏳', reminder.reminderContent)),
		textBlock(lines.join('\n')),
	);
	if (timezoneHint) container.addTextDisplayComponents(textBlock(`-# Using ${ timezoneHint } time. Wrong? Use /timezone`));
	return layoutMessage(container, getCardButtons(reminder, view, isOwner, isExpanded));
}

function earlySelect({ _id, earlyMinutes = 0 }: CreateReminder) {
	const customId: SelectCustomID = 'select-early';
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
		.setCustomId(`${ customId }:${ _id }`)
		.addOptions([{ name: 'No earlier reminder', value: 0 }, ...EARLY_OPTIONS].map(({ name, value }) => ({
			label: value ? `Also remind ${ name }` : name, value: String(value), default: value === earlyMinutes,
		}))));
}

function getCardButtons(reminder: CreateReminder, view: CardView, isOwner: boolean, isExpanded: boolean) {
	const id = reminder._id;
	const allRemindersButton = listPageButton(1, 'all').setEmoji('📚').setLabel('All reminders');

	if (reminder.isCanceled) {
		const buttons = [...(reminder.isModerated ? [] : [restoreButton(id)]), ...(view === 'private' ? [allRemindersButton] : [])];
		return buttons.length > 0 ? [buttonRow(...buttons)] : [];
	}

	const canToggle = reminder.guildId !== null;
	const toggle = canToggle ? [toggleDeliveryButton(id, reminder.sendInOriginalChannel)] : [];

	const skip = reminder.recurrence ? [skipButton(reminder)] : [];
	const options = isExpanded ? [buttonRow(...toggle, toggleUntilDoneButton(id, Boolean(reminder.untilDone)), ...skip, wikiButton('options', 'What\'s this?')), earlySelect(reminder)] : [];
	const more = optionsButton(id, isExpanded);

	switch (view) {
	case 'public':
		return [buttonRow(addRemindeeButton(id), editButton(id), cancelButton(id, 'Cancel / leave'), more), ...options];
	case 'private':
		if (!isOwner) return [buttonRow(cancelButton(id, 'Leave reminder'), allRemindersButton)];
		return [buttonRow(editButton(id), cancelButton(id, 'Cancel reminder'), more, allRemindersButton), ...options];
	case 'dm':
		return [buttonRow(editButton(id), cancelButton(id, 'Cancel reminder'), more), ...options];
	}
}
