import { TimestampStyles, time } from 'discord.js';
import { getChannelRemindersPage } from '../utils/databaseAcces';
import { truncate } from '../utils/functions';
import { formatRecurrence } from '../utils/recurrence';
import { buttonRow, offerModerationButton, serverPageButton } from './buttons';
import { createContainer, layoutMessage, textBlock, textWithButton } from './layout';

export async function renderServerReminders(channelIds: string[], requestedPage: number) {
	const { reminders, page, maxPages, total } = await getChannelRemindersPage(channelIds, requestedPage);
	const container = createContainer().addTextDisplayComponents(textBlock('### 🛡️ Reminders in this server'));
	for (const { _id, reminderContent, reminderDate, recurrence, channelId, receiverIds: [ownerId] } of reminders) {
		const content = truncate(reminderContent.replace(/\s+/g, ' ') || 'Reminder', 200);
		const repeats = recurrence ? `\n🔁 ${ formatRecurrence(recurrence) }` : '';
		container.addSectionComponents(textWithButton(
			`**${ content }**\n${ time(reminderDate, TimestampStyles.ShortDateTime) } · <#${ channelId }> · <@${ ownerId }>${ repeats }`,
			offerModerationButton(_id),
		));
	}
	container.addTextDisplayComponents(textBlock(total === 0
		? 'Nothing coming up in the channels you moderate.'
		: `-# Page ${ page }/${ maxPages } · ${ total } reminder${ total === 1 ? '' : 's' } in channels you moderate`));

	return layoutMessage(container, [buttonRow(
		serverPageButton(page - 1, 'previous').setEmoji('⬅️').setDisabled(page === 1),
		serverPageButton(page + 1, 'next').setEmoji('➡️').setDisabled(page === maxPages),
		serverPageButton(page, 'refresh').setEmoji('🔄'),
	)]);
}
