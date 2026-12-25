import { APIEmbedField, BaseInteraction, EmbedBuilder, MessageFlags, MessageFlagsBitField, TimestampStyles, time } from 'discord.js';
import { CreateReminder } from '../utils/DBTypes';
import { truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { OriginalReminderEmbed } from './embeds';
import { addRemindeeButton, buttonRow, cancelButton, editButton, listPageButton, refreshButton, restoreButton, toggleDeliveryButton } from './buttons';

/**
 * public: message in a channel, everyone can use the buttons
 * private: only visible to a single user
 * dm: direct message with the bot
 */
export type CardView = 'public' | 'private' | 'dm';

export function getCardView(interaction: BaseInteraction): CardView {
	if (interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())) {
		// The message isn't parsed by discord.js if the bot isn't a member of the server
		const flags = new MessageFlagsBitField(interaction.message.flags ?? 0);
		if (flags.has(MessageFlags.Ephemeral)) return 'private';
	}
	return interaction.inGuild() ? 'public' : 'dm';
}

/**
 * Creates the message that is used to view and manage a reminder
 * @param viewerId user the message is for, only relevant for private messages
 * @param timezoneHint timezone to display, if the user hasn't picked one yet
 */
export function renderReminderCard(reminder: CreateReminder, view: CardView, viewerId?: string, timezoneHint?: string) {
	const [ownerId] = reminder.receiverIds;
	const embed = EmbedBuilder.from(OriginalReminderEmbed)
		.setDescription(`### ${reminder.isCanceled ? '❌' : '⏳'} ${truncate(reminder.reminderContent || 'Reminder', 1500)}`);

	const fields: APIEmbedField[] = [];
	if (reminder.isCanceled) {
		fields.push({ name: 'Canceled', value: 'You won\'t be reminded of this.' });
	} else {
		fields.push(
			{ name: '📅 When', value: `${time(reminder.reminderDate, TimestampStyles.LongDateTime)}\n${time(reminder.reminderDate, TimestampStyles.RelativeTime)}` },
			{ name: '📬 Delivery', value: reminder.sendInOriginalChannel ? `In <#${reminder.channelId}>` : 'Via DM', inline: true },
		);
		if (reminder.recurrence) {
			fields.push({ name: '🔁 Repeats', value: formatRecurrence(reminder.recurrence), inline: true });
		}
		if (view !== 'dm') {
			fields.push({ name: '👥 For', value: truncate(reminder.receiverIds.map(id => `<@${id}>`).join(' '), 1000), inline: true });
		}
		if (reminder.messageUrl) {
			fields.push({ name: '🔗 About', value: `[Jump to message](${reminder.messageUrl})`, inline: true });
		}
	}
	embed.addFields(fields);

	if (timezoneHint) {
		embed.setFooter({ text: `Using ${timezoneHint} time. Wrong? Use /timezone` });
	}

	return {
		// Reminders before v2 used the content for explanations
		content: '',
		embeds: [embed],
		components: getCardButtons(reminder, view, viewerId === ownerId),
		allowedMentions: { parse: [] },
	};
}

function getCardButtons(reminder: CreateReminder, view: CardView, isOwner: boolean) {
	const id = reminder._id;
	const allRemindersButton = listPageButton(1, 'all').setEmoji('📚').setLabel('All reminders');

	if (reminder.isCanceled) {
		return [view === 'private' ? buttonRow(restoreButton(id), allRemindersButton) : buttonRow(restoreButton(id))];
	}

	// Reminders created in DMs can't be sent anywhere else
	const canToggle = reminder.guildId !== null;
	const toggle = canToggle ? [toggleDeliveryButton(id, reminder.sendInOriginalChannel)] : [];

	switch (view) {
	case 'public':
		return [
			buttonRow(addRemindeeButton(id), editButton(id), ...toggle),
			buttonRow(cancelButton(id, 'Cancel / leave'), refreshButton(id)),
		];
	case 'private':
		if (!isOwner) return [buttonRow(cancelButton(id, 'Leave reminder'), allRemindersButton)];
		return [buttonRow(editButton(id), ...toggle, cancelButton(id, 'Cancel reminder'), allRemindersButton)];
	case 'dm':
		return [buttonRow(editButton(id), ...toggle, cancelButton(id, 'Cancel reminder'))];
	}
}
