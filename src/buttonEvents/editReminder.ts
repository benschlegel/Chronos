import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { contentInputId, editReminderModal, repeatInputId, whenInputId } from '../components/modals';
import { asPrivate, updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, updateReminder } from '../utils/databaseAcces';
import { formatRecurrence } from '../utils/recurrence';
import { getParseErrorText, notActiveText, resolveTimezone } from '../utils/reminders';
import { formatInTimezone, parseReminder, parseRepeat } from '../utils/time';

export async function editReminder(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete) {
		await interaction.reply({ content: notActiveText, flags: MessageFlags.Ephemeral });
		return;
	}
	if (reminder.receiverIds[0] !== userId) {
		await interaction.reply({ content: '❌ Only the creator can edit this reminder.', flags: MessageFlags.Ephemeral });
		return;
	}

	const { timezone } = await resolveTimezone(userId);
	await interaction.showModal(editReminderModal(reminder, timezone));
}

export async function submitEditReminder(interaction: ModalSubmitInteraction, [reminderId]: string[]) {
	const userId = interaction.user.id;
	const { timezone } = await resolveTimezone(userId);
	const fail = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};
	const reminder = await findReminderById(reminderId);
	if (!reminder) return fail(notActiveText);

	const reminderContent = interaction.fields.getTextInputValue(contentInputId).trim();
	const when = interaction.fields.getTextInputValue(whenInputId).trim();
	const repeat = interaction.fields.getTextInputValue(repeatInputId).trim();

	// Keep the exact date if only something else was changed
	const isSameDate = formatInTimezone(reminder.reminderDate, timezone) === when;
	const parsed = isSameDate ? { reminder: { reminderDate: reminder.reminderDate, recurrence: undefined } } : parseReminder(when, timezone);
	if (parsed.reminder === undefined) return fail(getParseErrorText(parsed.error));
	let { reminderDate } = parsed.reminder;

	// Also allow "every monday at 9am" as date
	let recurrence = parsed.reminder.recurrence;
	if (!recurrence && repeat) {
		const isSameRepeat = reminder.recurrence && formatRecurrence(reminder.recurrence) === repeat;
		if (isSameDate && isSameRepeat) {
			recurrence = reminder.recurrence;
		} else {
			// The time may also be part of the repetition ("every day at 8am")
			const result = parseRepeat(repeat, timezone, reminderDate);
			if (typeof result === 'string') return fail(getParseErrorText(result));
			({ reminderDate, recurrence } = result);
		}
	}

	const updated = await updateReminder(reminderId, userId, { reminderContent, reminderDate, recurrence });
	if (!updated) return fail(notActiveText);

	const card = renderReminderCard(updated, getCardView(interaction), userId);
	if (interaction.isFromMessage()) {
		await updateLayout(interaction, card);
	} else {
		await interaction.reply(asPrivate(card));
	}
}
