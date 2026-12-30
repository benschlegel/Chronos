import { ButtonInteraction, MessageFlags } from 'discord.js';
import { buttonRow, moderateButton } from '../components/buttons';
import { asPrivate, createContainer, layoutMessage, noticeMessage, textBlock, updateLayout } from '../components/layout';
import { renderReminderCard } from '../components/reminderCard';
import { cancelAsModerator, findReminderById } from '../utils/databaseAcces';
import { CreateReminder } from '../utils/DBTypes';
import { stringify, truncate } from '../utils/functions';
import { canModerate } from '../utils/location';
import { logInfo, logWarn } from '../utils/logHelpers';
import { formatRecurrence } from '../utils/recurrence';

const notAllowedText = '⌛ This reminder isn\'t active anymore, or you\'re not allowed to cancel it.';

const shorten = (text: string) => truncate(text.replace(/\s+/g, ' '), 200);

export async function offerModeration(interaction: ButtonInteraction, reminder: CreateReminder, cardId?: string) {
	if (!canModerate(interaction, reminder)) return false;
	const { _id, receiverIds: [ownerId], channelId, recurrence, reminderContent } = reminder;
	const container = createContainer().addTextDisplayComponents(textBlock([
		'### 🛡️ Cancel this reminder for everyone?',
		`**${ shorten(reminderContent) }** by <@${ ownerId }>, in <#${ channelId }>${ recurrence ? `, repeats ${ formatRecurrence(recurrence) }` : '' }`,
		'You can do this because you\'re allowed to manage messages there. The creator gets a short message and can\'t restore it.',
	].join('\n')));
	await interaction.reply(asPrivate(layoutMessage(container, [buttonRow(moderateButton(_id, cardId))])));
	return true;
}

export async function openModeration(interaction: ButtonInteraction, reminderId: string) {
	const reminder = await findReminderById(reminderId);
	if (reminder && await offerModeration(interaction, reminder)) return;
	await interaction.reply({ content: notAllowedText, flags: MessageFlags.Ephemeral });
}

export async function moderateReminder(interaction: ButtonInteraction, reminderId: string, cardId: string) {
	const reminder = await findReminderById(reminderId);
	const canceled = reminder && canModerate(interaction, reminder) ? await cancelAsModerator(reminderId, reminder.channelId) : null;
	if (!canceled) {
		await interaction.reply({ content: notAllowedText, flags: MessageFlags.Ephemeral });
		return;
	}
	logInfo(`msg="reminder canceled by moderator" id="${ reminderId }" guildId="${ interaction.guildId }"`);
	await updateLayout(interaction, noticeMessage('✅ Canceled, nobody will be reminded of this anymore.'));

	const [ownerId] = canceled.receiverIds;
	const results = await Promise.allSettled([
		interaction.client.users.send(ownerId, {
			content: `🛡️ Your reminder **${ shorten(canceled.reminderContent) }** in <#${ canceled.channelId }> was canceled by a moderator, so it won't be sent anymore.`,
			allowedMentions: { parse: [] },
		}),
		cardId ? interaction.channel?.messages.edit(cardId, renderReminderCard(canceled, 'public')) : undefined,
	]);
	for (const result of results) {
		if (result.status === 'rejected') logWarn(`msg="couldn't tell others about canceled reminder" id="${ reminderId }" error="${ stringify(result.reason) }"`);
	}
}
