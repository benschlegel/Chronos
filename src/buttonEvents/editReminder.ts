import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { contentInputId, editReminderModal, repeatInputId, whenInputId } from '../components/modals';
import { asPrivate, updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, updateReminder } from '../utils/databaseAcces';
import { EARLY_WINDOW_MS, formatEarly, getEarlyFields } from '../utils/early';
import { formatRecurrence, getNextOccurrence, toWallTime } from '../utils/recurrence';
import { notActiveText, renderParseError, resolveTimezone } from '../utils/reminders';
import { formatInTimezone, includesTime, parseReminder, parseRepeat } from '../utils/time';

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

	const { timezone, is12Hour } = await resolveTimezone(userId);
	await interaction.showModal(editReminderModal(reminder, timezone, is12Hour));
}

const severalTimesText = '🕐 This reminder repeats at several times per day. Choose one of them, or change the times under *Repeat*.';

export async function submitEditReminder(interaction: ModalSubmitInteraction, [reminderId]: string[]) {
	const userId = interaction.user.id;
	const { timezone, is12Hour } = await resolveTimezone(userId);
	const fail = async (message: string | ReturnType<typeof renderParseError>) => {
		await interaction.reply({ ...(typeof message === 'string' ? { content: message } : message), flags: MessageFlags.Ephemeral });
	};
	const reminder = await findReminderById(reminderId);
	if (!reminder) return fail(notActiveText);

	const reminderContent = interaction.fields.getTextInputValue(contentInputId).trim();
	const when = interaction.fields.getTextInputValue(whenInputId).trim();
	const repeat = interaction.fields.getTextInputValue(repeatInputId).trim();

	const isSameDate = formatInTimezone(reminder.reminderDate, timezone, is12Hour) === when;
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
			const { times } = result.recurrence;
			if (isSameRepeat && times && includesTime(when, timezone)) {
				const chosen = toWallTime(reminderDate, timezone);
				if (!times.some(({ hour, minute }) => hour === chosen.hour && minute === chosen.minute)) return fail(severalTimesText);
				// e.g. 21:00, even if 9:00 is possible as well
				const next = getNextOccurrence(result.recurrence, new Date(reminderDate.getTime() - 1));
				if (next) Object.assign(result, { reminderDate: next, recurrence: { ...result.recurrence, anchor: next } });
			}
			({ reminderDate, recurrence } = result);
		}
	}

	const isSameSchedule = reminderDate.getTime() === reminder.reminderDate.getTime() && recurrence === reminder.recurrence;
	const early = reminder.earlyMinutes && !isSameSchedule ? getEarlyFields({ reminderDate, recurrence }, reminder.earlyMinutes, EARLY_WINDOW_MS) : undefined;
	const isEarlyRemoved = typeof early === 'string';

	const changes = { reminderContent, reminderDate, recurrence, ...(!recurrence && { timezone: parsed.reminder.timezone }) };
	const updated = await updateReminder(reminderId, userId, changes, isEarlyRemoved ? {} : early);
	if (!updated) return fail(notActiveText);

	const card = renderReminderCard(updated, getCardView(interaction), userId);
	if (interaction.isFromMessage()) {
		await updateLayout(interaction, card);
	} else {
		await interaction.reply(asPrivate(card));
	}
	if (isEarlyRemoved) {
		await interaction.followUp({ content: `⏱️ The additional reminder ${ formatEarly(reminder.earlyMinutes!) } was removed, because it doesn't fit the new date.`, flags: MessageFlags.Ephemeral });
	}
}
