import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { contentInputId, editReminderModal, repeatInputId, whenInputId } from '../components/modals';
import { asPrivate, updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, updateReminder } from '../utils/databaseAcces';
import { formatRecurrence } from '../utils/recurrence';
import { notActiveText, renderParseError, resolveTimezone } from '../utils/reminders';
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
	const fail = async (message: string | ReturnType<typeof renderParseError>) => {
		await interaction.reply({ ...(typeof message === 'string' ? { content: message } : message), flags: MessageFlags.Ephemeral });
	};
	const reminder = await findReminderById(reminderId);
	if (!reminder) return fail(notActiveText);

	const reminderContent = interaction.fields.getTextInputValue(contentInputId).trim();
	const when = interaction.fields.getTextInputValue(whenInputId).trim();
	const repeat = interaction.fields.getTextInputValue(repeatInputId).trim();

	const isSameDate = formatInTimezone(reminder.reminderDate, timezone) === when;
	const parsed = isSameDate ? { reminder: { reminderDate: reminder.reminderDate, timezone: reminder.timezone, recurrence: undefined } } : parseReminder(when, timezone);
	if (parsed.reminder === undefined) return fail(renderParseError(parsed.error));
	let { reminderDate } = parsed.reminder;

	let recurrence = parsed.reminder.recurrence;
	if (!recurrence && repeat) {
		const isSameRepeat = reminder.recurrence && formatRecurrence(reminder.recurrence) === repeat;
		if (isSameDate && isSameRepeat) {
			recurrence = reminder.recurrence;
		} else {
			const result = parseRepeat(repeat, timezone, reminderDate);
			if (typeof result === 'string') return fail(renderParseError(result));
			({ reminderDate, recurrence } = result);
		}
	}

	const updated = await updateReminder(reminderId, userId, { reminderContent, reminderDate, recurrence, ...(!recurrence && { timezone: parsed.reminder.timezone }) });
	if (!updated) return fail(notActiveText);

	const card = renderReminderCard(updated, getCardView(interaction), userId);
	if (interaction.isFromMessage()) {
		await updateLayout(interaction, card);
	} else {
		await interaction.reply(asPrivate(card));
	}
}
