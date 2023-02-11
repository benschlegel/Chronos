// make choice buttons

import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ButtonCustomID } from 'src/types';

// MakeChoice Buttons

const addRemindeeID: ButtonCustomID = 'add-remindee';
const editReminderID: ButtonCustomID = 'edit-reminder';
export const choiceRow1 = new ActionRowBuilder()
	.addComponents(
		new ButtonBuilder()
			.setCustomId(addRemindeeID)
			.setLabel('📅 Remind me as well')
			.setStyle(ButtonStyle.Primary),
	)
	.addComponents(
		new ButtonBuilder()
			.setCustomId(editReminderID)
			.setLabel('✏️ Edit reminder')
			.setStyle(ButtonStyle.Secondary),
	);
