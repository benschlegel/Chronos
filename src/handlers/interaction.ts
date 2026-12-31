import { ButtonInteraction, Interaction, MessageFlags, ModalSubmitInteraction, StringSelectMenuInteraction } from 'discord.js';
import { addRemindee } from '../buttonEvents/addRemindee';
import { toggleCardOptions } from '../buttonEvents/cardOptions';
import { cancelReminder, undoCancel } from '../buttonEvents/cancelReminder';
import { editReminder, submitEditReminder } from '../buttonEvents/editReminder';
import { openRecentReminder, showRecentList } from '../buttonEvents/listPage/recentReminders';
import { manageReminder, openList, openReminder, selectReminder, showPage } from '../buttonEvents/listPage/showPage';
import { moderateReminder, openModeration } from '../buttonEvents/moderateReminder';
import { refreshReminder } from '../buttonEvents/refreshReminder';
import { deleteReminderMessage, undoDone } from '../buttonEvents/sentReminder/deleteReminder';
import { openSnoozeMenu, snoozeCustom, snoozeReminder, submitSnooze } from '../buttonEvents/sentReminder/snoozeReminder';
import { stopMention } from '../buttonEvents/sentReminder/stopMention';
import { selectEarly } from '../buttonEvents/selectEarly';
import { skipNext } from '../buttonEvents/skipNext';
import { toggleDelivery } from '../buttonEvents/toggleDelivery';
import { changeUntilDone } from '../buttonEvents/toggleUntilDone';
import { turnOffSummary } from '../commands/dailySummary';
import { openFeedback, submitFeedback } from '../commands/feedback';
import { deleteData, openPrivacy } from '../commands/privacy';
import { submitRemindMessage } from '../commands/remindMessage';
import { showServerPage } from '../commands/serverReminders';
import { editSetting, openSettings, submitSummary, submitTimezone, toggleSetting } from '../commands/settings';
import { submitSnoozePresets } from '../commands/snoozePresets';
import { moveExistingReminders, selectTimezone } from '../commands/timezone';
import { trackActiveUser, trackCommand } from '../monitoring/prometheus';
import { ButtonCustomID, LegacyButtonCustomID, ModalCustomID, SelectCustomID } from '../types';
import { stringify } from '../utils/functions';
import { logError } from '../utils/logHelpers';
import { messageCommands, slashCommands } from './command';

type ButtonHandler = (interaction: ButtonInteraction, firstArg: string, secondArg: string) => Promise<void>;

const buttonHandlers: Record<ButtonCustomID | LegacyButtonCustomID, ButtonHandler> = {
	'add-remindee': addRemindee,
	'edit-reminder': editReminder,
	'cancel-reminder': cancelReminder,
	'restore-reminder': undoCancel,
	'toggle-delivery': toggleDelivery,
	'refresh-reminder': refreshReminder,
	'card-options': toggleCardOptions,
	'open-feedback': openFeedback,
	'moderate-reminder': moderateReminder,
	'offer-moderation': openModeration,
	'server-page': showServerPage,
	'open-settings': openSettings,
	'edit-setting': editSetting,
	'toggle-setting': toggleSetting,
	'open-privacy': openPrivacy,
	'delete-data': deleteData,
	'toggle-until-done': changeUntilDone,
	'skip-next': skipNext,
	'delete-reminder': deleteReminderMessage,
	'undo-done': undoDone,
	'snooze': snoozeReminder,
	'snooze-menu': openSnoozeMenu,
	'snooze-custom': snoozeCustom,
	'list-page': showPage,
	'open-list': openList,
	'open-reminder': openReminder,
	'list-recent': showRecentList,
	'open-recent': openRecentReminder,
	'manage-reminder': manageReminder,
	'disable-summary': turnOffSummary,
	'stop-mention': stopMention,
	'move-reminders': moveExistingReminders,
	'previous-page': openList,
	'next-page': openList,
	'refresh-page': openList,
};

const modalHandlers: Record<ModalCustomID, (interaction: ModalSubmitInteraction, args: string[]) => Promise<void>> = {
	'edit-reminder-modal': submitEditReminder,
	'remind-message-modal': submitRemindMessage,
	'snooze-modal': submitSnooze,
	'snooze-presets-modal': submitSnoozePresets,
	'feedback-modal': submitFeedback,
	'timezone-modal': submitTimezone,
	'summary-modal': submitSummary,
};

const selectHandlers: Record<SelectCustomID, (interaction: StringSelectMenuInteraction, args: string[]) => Promise<void>> = {
	'select-reminder': selectReminder,
	'select-timezone': selectTimezone,
	'select-early': selectEarly,
};

// messages sent before v2
function getLegacyReminderId(interaction: ButtonInteraction) {
	return interaction.message.embeds?.[0]?.footer?.text ?? interaction.message.id;
}

export async function handleBotInteraction(interaction: Interaction) {
	try {
		if (!interaction.isAutocomplete()) trackActiveUser(interaction.user.id);
		if (interaction.isButton()) {
			const [name, id, ...args] = interaction.customId.split(':');
			const handler = buttonHandlers[name as ButtonCustomID];
			// presets can contain ":"
			await handler?.(interaction, id ?? getLegacyReminderId(interaction), args.join(':'));
		} else if (interaction.isStringSelectMenu()) {
			const [name, ...args] = interaction.customId.split(':');
			await selectHandlers[name as SelectCustomID]?.(interaction, args);
		} else if (interaction.isModalSubmit()) {
			const [name, ...args] = interaction.customId.split(':');
			await modalHandlers[name as ModalCustomID]?.(interaction, args);
		} else if (interaction.isAutocomplete()) {
			await slashCommands.get(interaction.commandName)?.autocomplete?.(interaction);
		} else if (interaction.isMessageContextMenuCommand()) {
			trackCommand(interaction.commandName);
			await messageCommands.get(interaction.commandName)?.execute(interaction);
		} else if (interaction.isChatInputCommand()) {
			const subcommand = interaction.options.getSubcommand(false);
			trackCommand(`/${ interaction.commandName }${ subcommand ? ` ${ subcommand }` : '' }`);
			await slashCommands.get(interaction.commandName)?.execute(interaction);
		}
	} catch (error) {
		logError(`msg="error while handling interaction" type="${ interaction.type }" error="${ stringify(error) }"`);
		await replyWithError(interaction);
	}
}

async function replyWithError(interaction: Interaction) {
	if (!interaction.isRepliable()) return;
	const message = { content: '💥 Something went wrong, please try again.', flags: MessageFlags.Ephemeral } as const;
	try {
		if (interaction.replied || interaction.deferred) {
			await interaction.followUp(message);
		} else {
			await interaction.reply(message);
		}
	} catch (error) {
		logError(`msg="couldn't send error message" error="${ stringify(error) }"`);
	}
}
