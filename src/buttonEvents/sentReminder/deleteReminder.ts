import { ButtonInteraction, MessageFlags } from 'discord.js';
import { buttonRow, undoDoneButton } from '../../components/buttons';
import { NAG_INTERVAL } from '../../intervalFunctions/sendNags';
import { createMessage } from '../../intervalFunctions/sendReminders';
import { acknowledgeNag, findReminderById, resumeNag } from '../../utils/databaseAcces';
import { secondsToMs, stringify } from '../../utils/functions';
import { logDebug } from '../../utils/logHelpers';
import { getSnoozePresets } from '../../utils/snooze';

const HIDE_UNDO_AFTER = secondsToMs(30);

/**
 * Deletes the message of a reminder that was already sent
 * @param untilDone set if the reminder is sent again until this button is used
 */
export async function deleteReminderMessage(interaction: ButtonInteraction, reminderId: string, untilDone?: string) {
	const userId = interaction.user.id;
	let doneBy = [userId];
	const reply = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};
	if (interaction.inGuild()) {
		const { users, roles, everyone } = interaction.message.mentions;
		// In channels, only users that were reminded are allowed to delete the message
		if (!users.has(userId)) return reply('❌ Only people who were reminded can remove this message.');

		if (users.size > 1 || roles.size > 0 || everyone) {
			// Others might not have seen it yet. If the reminder doesn't exist anymore, the message is old enough to be removed by anyone
			const reminder = await findReminderById(reminderId);
			if (reminder && reminder.receiverIds[0] !== userId) {
				if (!untilDone) return reply('👥 Others were reminded as well, so only the creator can remove this message.');
				await acknowledgeNag(reminderId, [userId]);
				return reply('✓ Got it, I won\'t remind you of this again. The message stays for the others.');
			}
			// Without the message, nobody else could press the button
			doneBy = [...users.keys()];
		}
	}
	if (untilDone) await acknowledgeNag(reminderId, doneBy);

	// Going through the interaction doesn't require any permissions in the channel
	await interaction.deferUpdate();
	await interaction.deleteReply();
	const notice = await interaction.followUp({ content: '✓ Done', components: [buttonRow(undoDoneButton(reminderId))], flags: MessageFlags.Ephemeral });
	setTimeout(() => {
		interaction.deleteReply(notice).catch(err => logDebug(`msg="couldn't hide undo" error="${ stringify(err) }"`));
	}, HIDE_UNDO_AFTER).unref();
}

/**
 * Sends the message of a reminder again, after it was marked as done
 */
export async function undoDone(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || (!reminder.receiverIds.includes(userId) && reminder.mention !== userId)) {
		await interaction.reply({ content: '⌛ This reminder doesn\'t exist anymore.', flags: MessageFlags.Ephemeral });
		return;
	}

	const inGuild = interaction.inGuild();
	const isShared = inGuild && reminder.sendInOriginalChannel && reminder.receiverIds[0] === userId;
	const users = isShared ? reminder.receiverIds : [userId];
	// Recurring reminders already contain their next date
	const dueAt = reminder.isComplete ? reminder.reminderDate : undefined;
	await interaction.deferUpdate();
	const message = await interaction.followUp({
		...createMessage(reminder, {
			tags: inGuild ? users.map(id => `<@${ id }>`) : [],
			isHidden: inGuild && Boolean(reminder.isPrivate) && !reminder.sendInOriginalChannel,
			presets: await getSnoozePresets(users),
			dueAt,
		}),
		// Users have to be mentioned to be able to use the buttons, but they already know about it
		allowedMentions: { users, parse: [] },
		flags: MessageFlags.SuppressNotifications,
	});
	if (reminder.untilDone) {
		const nag = { nextAt: new Date(Date.now() + NAG_INTERVAL), dueAt: dueAt ?? new Date(), count: 0, pending: users.filter(id => reminder.receiverIds.includes(id)), messages: {} };
		await resumeNag(reminderId, nag, inGuild ? 'channel' : userId, { channelId: interaction.channelId, messageId: message.id });
	}
	await interaction.deleteReply();
}
