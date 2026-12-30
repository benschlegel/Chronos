import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { ModalCustomID } from '../types';
import { CreateReminder, Recurrence } from '../utils/DBTypes';
import { MAX_REMINDER_LENGTH } from '../utils/constants';
import { truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { MAX_PRESET_LENGTH } from '../utils/snooze';
import { formatInTimezone } from '../utils/time';

export const whenInputId = 'when';
export const contentInputId = 'content';
export const repeatInputId = 'repeat';
export const feedbackInputId = 'feedback';
export const timezoneInputId = 'timezone';
export const summaryInputId = 'summary';
export const MIN_FEEDBACK_LENGTH = 5;
export const MAX_FEEDBACK_LENGTH = 1000;
export const presetInputIds = ['first', 'second', 'third'] as const;

function whenInput(timezone: string, value?: string) {
	const input = new TextInputBuilder()
		.setCustomId(whenInputId)
		.setStyle(TextInputStyle.Short)
		.setPlaceholder('tomorrow at 9am')
		.setMaxLength(100)
		.setRequired(true);
	if (value) input.setValue(value);
	return new LabelBuilder().setLabel('When?').setDescription(`e.g. "in 2 hours" or "friday at 18:00" (${timezone})`).setTextInputComponent(input);
}

function contentInput(value: string) {
	const input = new TextInputBuilder()
		.setCustomId(contentInputId)
		.setStyle(TextInputStyle.Paragraph)
		.setMaxLength(MAX_REMINDER_LENGTH)
		.setRequired(true);
	if (value) input.setValue(truncate(value, MAX_REMINDER_LENGTH));
	return new LabelBuilder().setLabel('What?').setTextInputComponent(input);
}

// longest possible text is about 180, with 7 days, 10 times and an end
const MAX_REPEAT_LENGTH = 250;

function repeatInput(recurrence?: Recurrence) {
	const input = new TextInputBuilder()
		.setCustomId(repeatInputId)
		.setStyle(TextInputStyle.Short)
		.setPlaceholder('every weekday')
		.setMaxLength(MAX_REPEAT_LENGTH)
		.setRequired(false);
	if (recurrence) input.setValue(formatRecurrence(recurrence));
	return new LabelBuilder().setLabel('Repeat?').setDescription('e.g. "every monday" or "every day until june", leave empty to not repeat').setTextInputComponent(input);
}

function modal(customId: ModalCustomID, args: string[], title: string) {
	return new ModalBuilder().setCustomId([customId, ...args].join(':')).setTitle(title);
}

export function editReminderModal(reminder: CreateReminder, timezone: string, is12Hour: boolean) {
	return modal('edit-reminder-modal', [reminder._id], 'Edit reminder')
		.addLabelComponents(contentInput(reminder.reminderContent), whenInput(timezone, formatInTimezone(reminder.reminderDate, timezone, is12Hour)), repeatInput(reminder.recurrence));
}

export function snoozeModal(reminderId: string, timezone: string) {
	return modal('snooze-modal', [reminderId], 'Snooze reminder').addLabelComponents(whenInput(timezone));
}

export function snoozePresetsModal(presets: string[]) {
	return modal('snooze-presets-modal', [], 'Snooze buttons').addLabelComponents(presetInputIds.map((id, i) => {
		const input = new TextInputBuilder()
			.setCustomId(id)
			.setStyle(TextInputStyle.Short)
			.setPlaceholder(['30 min', 'tomorrow morning', 'monday at 9am'][i])
			.setMaxLength(MAX_PRESET_LENGTH)
			.setRequired(false);
		if (presets[i]) input.setValue(presets[i]);
		const label = new LabelBuilder().setLabel(`Button ${ i + 1 }`).setTextInputComponent(input);
		return i === 0 ? label.setDescription('Leave everything empty to go back to the defaults') : label;
	}));
}

export function timezoneModal() {
	const input = new TextInputBuilder().setCustomId(timezoneInputId).setStyle(TextInputStyle.Short).setPlaceholder('Vienna').setMaxLength(50).setRequired(true);
	return modal('timezone-modal', [], 'Change timezone').addLabelComponents(
		new LabelBuilder().setLabel('Where are you?').setDescription('A city, country or abbreviation, e.g. "Austin", "Germany" or "EST"').setTextInputComponent(input),
	);
}

export function summaryModal(time?: string) {
	const input = new TextInputBuilder().setCustomId(summaryInputId).setStyle(TextInputStyle.Short).setPlaceholder('8am').setMaxLength(20).setRequired(false);
	if (time) input.setValue(time);
	return modal('summary-modal', [], 'Daily summary').addLabelComponents(
		new LabelBuilder().setLabel('When should it be sent?').setDescription('e.g. "7:30" or "8am", leave empty to turn it off').setTextInputComponent(input),
	);
}

export function feedbackModal() {
	const input = new TextInputBuilder()
		.setCustomId(feedbackInputId)
		.setStyle(TextInputStyle.Paragraph)
		.setPlaceholder('It would be great if…')
		.setMinLength(MIN_FEEDBACK_LENGTH)
		.setMaxLength(MAX_FEEDBACK_LENGTH)
		.setRequired(true);
	return modal('feedback-modal', [], 'Send feedback').addLabelComponents(
		new LabelBuilder().setLabel('What should be better?').setDescription('Ideas, bugs, or dates I didn\'t understand. Saved together with your user id.').setTextInputComponent(input),
	);
}

export function remindMessageModal(channelId: string, messageId: string, content: string, timezone: string) {
	return modal('remind-message-modal', [channelId, messageId], 'Remind me about this')
		.addLabelComponents(whenInput(timezone), contentInput(content));
}
