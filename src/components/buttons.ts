// make choice buttons

import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ButtonCustomID } from 'src/types';

// MakeChoice Buttons

const addRemindeeID: ButtonCustomID = 'add-remindee';
const editReminderID: ButtonCustomID = 'edit-reminder';
const cancelReminderID: ButtonCustomID = 'cancel-reminder';
const toggleDeliveryID: ButtonCustomID = 'toggle-delivery';
const refreshReminderID: ButtonCustomID = 'refresh-reminder';
const prevPageID: ButtonCustomID = 'previous-page';
const nextPageID: ButtonCustomID = 'next-page';
const refreshPageID: ButtonCustomID = 'refresh-page';
const deleteReminderID: ButtonCustomID = 'delete-reminder';
export const buttonRow1 = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(addRemindeeID)
			.setEmoji('📅')
			.setLabel('Remind me as well')
			.setStyle(ButtonStyle.Primary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(editReminderID)
			.setEmoji('✏️')
			.setLabel('Edit reminder')
			.setStyle(ButtonStyle.Secondary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(toggleDeliveryID)
			.setEmoji('✉️')
			.setLabel('Toggle delivery')
			.setStyle(ButtonStyle.Secondary),
	);

export const buttonRow1DMReminder = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(editReminderID)
			.setEmoji('✏️')
			.setLabel('Edit reminder')
			.setStyle(ButtonStyle.Secondary),
	);

export const buttonRow1DMShow = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(editReminderID)
			.setEmoji('✏️')
			.setLabel('Edit reminder')
			.setStyle(ButtonStyle.Secondary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(toggleDeliveryID)
			.setEmoji('✉️')
			.setLabel('Toggle delivery')
			.setStyle(ButtonStyle.Secondary));

export const buttonRow2 = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(cancelReminderID)
			.setEmoji('✖')
			.setLabel('Delete reminder')
			.setStyle(ButtonStyle.Danger),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(refreshReminderID)
			.setEmoji('🔄')
			.setStyle(ButtonStyle.Secondary),
	);

export const listButtonRow2 = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(prevPageID)
			.setEmoji('⬅️')
			.setStyle(ButtonStyle.Secondary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(nextPageID)
			.setEmoji('➡️')
			.setStyle(ButtonStyle.Secondary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(refreshPageID)
			.setEmoji('🔄')
			.setStyle(ButtonStyle.Secondary),
	);

export const listButtonRow2DisableNext = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(prevPageID)
			.setEmoji('⬅️')
			.setStyle(ButtonStyle.Secondary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(nextPageID)
			.setEmoji('➡️')
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(true),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(refreshPageID)
			.setEmoji('🔄')
			.setStyle(ButtonStyle.Secondary),
	);

export const listButtonRow2DisablePrev = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(prevPageID)
			.setEmoji('⬅️')
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(true),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(nextPageID)
			.setEmoji('➡️')
			.setStyle(ButtonStyle.Secondary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(refreshPageID)
			.setEmoji('🔄')
			.setStyle(ButtonStyle.Secondary),
	);

export const listButtonRow2DisablePrevNext = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(prevPageID)
			.setEmoji('⬅️')
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(true),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(nextPageID)
			.setEmoji('➡️')
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(true),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(refreshPageID)
			.setEmoji('🔄')
			.setStyle(ButtonStyle.Secondary),
	);

export const deleteReminderButton = new ActionRowBuilder<ButtonBuilder>()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(deleteReminderID)
			.setEmoji('✖')
			.setLabel('Delete message')
			.setStyle(ButtonStyle.Danger),
	);
