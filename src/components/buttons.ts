import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ButtonCustomID } from '../types';
import { wikiLinks } from '../utils/constants';
import { CreateReminder, ListFilter } from '../utils/DBTypes';
import { SnoozePreset } from '../utils/snooze';
import type { EditableSetting, SettingToggle } from './settings';

function button(customId: ButtonCustomID, args: (string | number)[], style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId([customId, ...args].join(':')).setStyle(style);
}

export function buttonRow(...buttons: ButtonBuilder[]) {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

// ✓ and ✕ use the text color, unlike emojis
export const addRemindeeButton = (id: string) => button('add-remindee', [id], ButtonStyle.Primary).setEmoji('📅').setLabel('Remind me as well');
export const editButton = (id: string) => button('edit-reminder', [id]).setEmoji('✏️').setLabel('Edit');
export const optionsButton = (id: string, isExpanded: boolean) => button('card-options', [id, isExpanded ? 'hide' : 'show']).setEmoji('⚙️').setLabel(isExpanded ? 'Less' : 'More');
export const restoreButton = (id: string) => button('restore-reminder', [id]).setEmoji('↩️').setLabel('Undo');
export const cancelButton = (id: string, label: string) => button('cancel-reminder', [id], ButtonStyle.Danger).setLabel(`✕ ${ label }`);
export const moderateButton = (id: string, cardId?: string) => button('moderate-reminder', cardId ? [id, cardId] : [id], ButtonStyle.Danger).setLabel('✕ Cancel for everyone');
export const offerModerationButton = (id: string) => button('offer-moderation', [id]).setLabel('Cancel…');
export const serverPageButton = (page: number, key: 'previous' | 'next' | 'refresh') => button('server-page', [page, key]);
export const toggleDeliveryButton = (id: string, sendInOriginalChannel: boolean) => button('toggle-delivery', [id])
	.setEmoji(sendInOriginalChannel ? '✉️' : '📢')
	.setLabel(sendInOriginalChannel ? 'Send as DM instead' : 'Send in channel instead');
export const toggleUntilDoneButton = (id: string, untilDone: boolean) => button('toggle-until-done', [id])
	.setEmoji(untilDone ? '🔕' : '🔔')
	.setLabel(untilDone ? 'Remind only once' : 'Remind until done');
// date prevents skipping twice
export const skipButton = ({ _id, reminderDate }: CreateReminder) => button('skip-next', [_id, reminderDate.getTime()]).setEmoji('⏭️').setLabel('Skip next');

// key keeps ids unique
export const listPageButton = (page: number, key: 'previous' | 'next' | 'refresh' | 'all', filter?: ListFilter) => button('list-page', [page, key, ...(filter ? [filter] : [])]);
export const openReminderButton = (id: string) => button('open-reminder', [id]).setLabel('Open');
export const recentListButton = (label = 'Recently done') => button('list-recent', []).setEmoji('🕘').setLabel(label);
export const openRecentButton = (id: string) => button('open-recent', [id]).setLabel('Open');

export const settingsButton = (label = 'All settings') => button('open-settings', []).setEmoji('⚙️').setLabel(label);
export const editSettingButton = (setting: EditableSetting) => button('edit-setting', [setting]).setLabel('Change');
export const toggleSettingButton = (key: SettingToggle, isOn: boolean) => button('toggle-setting', [key, isOn ? 'off' : 'on'], isOn ? ButtonStyle.Success : ButtonStyle.Secondary).setLabel(isOn ? 'On' : 'Off');

export const openListButton = () => button('open-list', []).setEmoji('📚').setLabel('All reminders');
export const disableSummaryButton = () => button('disable-summary', []).setEmoji('🔕').setLabel('Turn off');
export const wikiButton = (page: keyof typeof wikiLinks = 'home', label = 'Wiki') => new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(wikiLinks[page]).setEmoji('📖').setLabel(label);
export const privacyButton = (label: string) => button('open-privacy', []).setLabel(label);
export const deleteDataButton = () => button('delete-data', ['ask']).setEmoji('🗑️').setLabel('Delete my data');
export const confirmDeleteDataButton = () => button('delete-data', ['confirm'], ButtonStyle.Danger).setLabel('✕ Delete everything');
export const feedbackButton = () => button('open-feedback', []).setEmoji('💌').setLabel('Send feedback');
export const moveRemindersButton = (amount: number) => button('move-reminders', [], ButtonStyle.Primary).setEmoji('🌍').setLabel(amount === 1 ? 'Move 1 reminder' : `Move ${ amount } reminders`);
export const undoDoneButton = (id: string) => button('undo-done', [id]).setEmoji('↩️').setLabel('Undo');

export function snoozeButtons(id: string, presets: SnoozePreset[]) {
	return [
		...presets.map(({ label, value }) => button('snooze', [id, value]).setLabel(label)),
		button('snooze-custom', [id]).setLabel('Custom…'),
	];
}

export const manageButton = (id: string, label: string) => button('manage-reminder', [id]).setLabel(label);

export function deliveredReminderRows({ _id, recurrence, untilDone }: CreateReminder, presets?: SnoozePreset[], hasMentionedUser = false) {
	const done = button('delete-reminder', untilDone ? [_id, 'until-done'] : [_id], ButtonStyle.Success).setLabel('✓ Done');
	const manage = recurrence ? [
		manageButton(_id, 'Edit or stop repeating').setEmoji('🔁'),
		...(hasMentionedUser ? [button('stop-mention', [_id]).setEmoji('🔕').setLabel('Stop mentioning me')] : []),
	] : [];
	if (!presets) return [buttonRow(done, button('snooze-menu', [_id]).setEmoji('💤').setLabel('Snooze'), ...manage)];

	const [first, ...others] = snoozeButtons(_id, presets);
	const actions = buttonRow(done, first.setEmoji('💤').setLabel(`Snooze ${ presets[0].label.replace(/^in\s+/i, '') }`), ...others);
	return manage.length > 0 ? [actions, buttonRow(...manage)] : [actions];
}
