import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ButtonCustomID } from '../types';

function button(customId: ButtonCustomID, args: (string | number)[], style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId([customId, ...args].join(':')).setStyle(style);
}

export function buttonRow(...buttons: ButtonBuilder[]) {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

export const addRemindeeButton = (id: string) => button('add-remindee', [id], ButtonStyle.Primary).setEmoji('📅').setLabel('Remind me as well');
export const editButton = (id: string) => button('edit-reminder', [id]).setEmoji('✏️').setLabel('Edit');
export const refreshButton = (id: string) => button('refresh-reminder', [id]).setEmoji('🔄');
export const restoreButton = (id: string) => button('restore-reminder', [id]).setEmoji('↩️').setLabel('Undo');
export const cancelButton = (id: string, label: string) => button('cancel-reminder', [id], ButtonStyle.Danger).setEmoji('✖️').setLabel(label);
export const toggleDeliveryButton = (id: string, sendInOriginalChannel: boolean) => button('toggle-delivery', [id])
	.setEmoji(sendInOriginalChannel ? '✉️' : '📢')
	.setLabel(sendInOriginalChannel ? 'Send as DM instead' : 'Send in channel instead');

// The last argument is only used to keep the custom ids within a message unique
export const listPageButton = (page: number, key: 'previous' | 'next' | 'refresh' | 'all') => button('list-page', [page, key]);

export const openListButton = () => button('open-list', []).setEmoji('📚').setLabel('All reminders');
export const disableSummaryButton = () => button('disable-summary', []).setEmoji('🔕').setLabel('Turn off');

export function deliveredReminderRows(id: string, isRecurring: boolean) {
	const actions = buttonRow(
		button('snooze', [id, 10]).setEmoji('💤').setLabel('10 min'),
		button('snooze', [id, 60]).setLabel('1 hour'),
		button('snooze', [id, 24 * 60]).setLabel('1 day'),
		button('snooze-custom', [id]).setLabel('Custom…'),
		button('delete-reminder', [id], ButtonStyle.Success).setEmoji('✔️').setLabel('Done'),
	);
	return isRecurring ? [actions, buttonRow(button('manage-reminder', [id]).setEmoji('🔁').setLabel('Edit or stop repeating'))] : [actions];
}
