import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ButtonCustomID } from '../types';
import { CreateReminder } from '../utils/DBTypes';
import { SnoozePreset } from '../utils/snooze';

function button(customId: ButtonCustomID, args: (string | number)[], style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId([customId, ...args].join(':')).setStyle(style);
}

export function buttonRow(...buttons: ButtonBuilder[]) {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

// ✓ and ✕ are part of the label, because they are displayed in the color of the text. The emojis ✔️ and ✖️ are always dark.
export const addRemindeeButton = (id: string) => button('add-remindee', [id], ButtonStyle.Primary).setEmoji('📅').setLabel('Remind me as well');
export const editButton = (id: string) => button('edit-reminder', [id]).setEmoji('✏️').setLabel('Edit');
export const refreshButton = (id: string) => button('refresh-reminder', [id]).setEmoji('🔄');
export const restoreButton = (id: string) => button('restore-reminder', [id]).setEmoji('↩️').setLabel('Undo');
export const cancelButton = (id: string, label: string) => button('cancel-reminder', [id], ButtonStyle.Danger).setLabel(`✕ ${ label }`);
export const toggleDeliveryButton = (id: string, sendInOriginalChannel: boolean) => button('toggle-delivery', [id])
	.setEmoji(sendInOriginalChannel ? '✉️' : '📢')
	.setLabel(sendInOriginalChannel ? 'Send as DM instead' : 'Send in channel instead');
export const toggleUntilDoneButton = (id: string, untilDone: boolean) => button('toggle-until-done', [id])
	.setEmoji(untilDone ? '🔕' : '🔔')
	.setLabel(untilDone ? 'Remind only once' : 'Remind until done');
// Contains the date, so using an outdated message or clicking twice doesn't skip something else
export const skipButton = ({ _id, reminderDate }: CreateReminder) => button('skip-next', [_id, reminderDate.getTime()]).setEmoji('⏭️').setLabel('Skip next');

// The last argument is only used to keep the custom ids within a message unique
export const listPageButton = (page: number, key: 'previous' | 'next' | 'refresh' | 'all') => button('list-page', [page, key]);
export const openReminderButton = (id: string) => button('open-reminder', [id]).setLabel('Open');
export const recentListButton = (label = 'Recently done') => button('list-recent', []).setEmoji('🕘').setLabel(label);
export const openRecentButton = (id: string) => button('open-recent', [id]).setLabel('Open');

export const openListButton = () => button('open-list', []).setEmoji('📚').setLabel('All reminders');
export const disableSummaryButton = () => button('disable-summary', []).setEmoji('🔕').setLabel('Turn off');
export const undoDoneButton = (id: string) => button('undo-done', [id]).setEmoji('↩️').setLabel('Undo');

export function snoozeButtons(id: string, presets: SnoozePreset[]) {
	return [
		...presets.map(({ label, value }, i) => {
			const preset = button('snooze', [id, value]).setLabel(label);
			return i === 0 ? preset.setEmoji('💤') : preset;
		}),
		button('snooze-custom', [id]).setLabel('Custom…'),
	];
}

export function deliveredReminderRows({ _id, recurrence, untilDone }: CreateReminder, presets: SnoozePreset[]) {
	const done = button('delete-reminder', untilDone ? [_id, 'until-done'] : [_id], ButtonStyle.Success).setLabel('✓ Done');
	const actions = buttonRow(...snoozeButtons(_id, presets), done);
	return recurrence ? [actions, buttonRow(button('manage-reminder', [_id]).setEmoji('🔁').setLabel('Edit or stop repeating'))] : [actions];
}
