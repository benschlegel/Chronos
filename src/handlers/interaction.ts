import { ButtonInteraction, Interaction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { addRemindee } from '../buttonEvents/addRemindee';
import { cancelReminder, undoCancel } from '../buttonEvents/cancelReminder';
import { editReminder, submitEditReminder } from '../buttonEvents/editReminder';
import { manageReminder, openList, selectReminder, showPage } from '../buttonEvents/listPage/showPage';
import { refreshReminder } from '../buttonEvents/refreshReminder';
import { deleteReminderMessage } from '../buttonEvents/sentReminder/deleteReminder';
import { snoozeCustom, snoozeReminder, submitSnooze } from '../buttonEvents/sentReminder/snoozeReminder';
import { toggleDelivery } from '../buttonEvents/toggleDelivery';
import { turnOffSummary } from '../commands/dailySummary';
import { submitRemindMessage } from '../commands/remindMessage';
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
	'delete-reminder': deleteReminderMessage,
	'snooze': snoozeReminder,
	'snooze-custom': snoozeCustom,
	'list-page': showPage,
	'open-list': openList,
	'manage-reminder': manageReminder,
	'disable-summary': turnOffSummary,
	'previous-page': openList,
	'next-page': openList,
	'refresh-page': openList,
};

const modalHandlers: Record<ModalCustomID, (interaction: ModalSubmitInteraction, args: string[]) => Promise<void>> = {
	'edit-reminder-modal': submitEditReminder,
	'remind-message-modal': submitRemindMessage,
	'snooze-modal': submitSnooze,
};

/**
 * Buttons sent before v2 don't contain the reminder id. It's either the footer ('/show-reminder') or the id of the message.
 */
function getLegacyReminderId(interaction: ButtonInteraction) {
	return interaction.message.embeds?.[0]?.footer?.text ?? interaction.message.id;
}

/**
 * Handles all interactions (button events, commands, modals)
 * @param interaction incoming interaction
 */
export async function handleBotInteraction(interaction: Interaction) {
	try {
		if (interaction.isButton()) {
			const [name, ...args] = interaction.customId.split(':');
			const handler = buttonHandlers[name as ButtonCustomID];
			await handler?.(interaction, args[0] ?? getLegacyReminderId(interaction), args[1]);
		} else if (interaction.isStringSelectMenu()) {
			if (interaction.customId === 'select-reminder' satisfies SelectCustomID) await selectReminder(interaction);
		} else if (interaction.isModalSubmit()) {
			const [name, ...args] = interaction.customId.split(':');
			await modalHandlers[name as ModalCustomID]?.(interaction, args);
		} else if (interaction.isAutocomplete()) {
			await slashCommands.get(interaction.commandName)?.autocomplete?.(interaction);
		} else if (interaction.isMessageContextMenuCommand()) {
			await messageCommands.get(interaction.commandName)?.execute(interaction);
		} else if (interaction.isChatInputCommand()) {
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
		// The interaction expired
		logError(`msg="couldn't send error message" error="${ stringify(error) }"`);
	}
}
