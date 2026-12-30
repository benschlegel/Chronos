import { ButtonInteraction, MessageFlags } from 'discord.js';
import { buttonRow, moderateButton, undoDoneButton } from '../../components/buttons';
import { NAG_INTERVAL } from '../../intervalFunctions/sendNags';
import { createMessage } from '../../intervalFunctions/sendReminders';
import { acknowledgeNag, findReminderById, resumeNag } from '../../utils/databaseAcces';
import { secondsToMs, stringify } from '../../utils/functions';
import { canModerate } from '../../utils/location';
import { logDebug } from '../../utils/logHelpers';
import { getSnoozePresets } from '../../utils/snooze';
import { offerModeration } from '../moderateReminder';

const HIDE_UNDO_AFTER = secondsToMs(30);

export async function deleteReminderMessage(interaction: ButtonInteraction, reminderId: string, untilDone?: string) {
	const userId = interaction.user.id;
	let doneBy = [userId];
	const reply = async (content: string, components: ReturnType<typeof buttonRow>[] = []) => {
		await interaction.reply({ content, components, flags: MessageFlags.Ephemeral });
	};
	if (interaction.inGuild()) {
		const { users, roles, everyone } = interaction.message.mentions;
		if (!users.has(userId)) {
			const reminder = await findReminderById(reminderId);
			if (reminder && await offerModeration(interaction, reminder)) return;
			return reply('❌ Only people who were reminded can remove this message.');
		}

		if (users.size > 1 || roles.size > 0 || everyone) {
			const reminder = await findReminderById(reminderId);
			if (reminder && reminder.receiverIds[0] !== userId) {
				const moderation = canModerate(interaction, reminder) ? [buttonRow(moderateButton(reminderId))] : [];
				if (!untilDone) return reply('👥 Others were reminded as well, so only the creator can remove this message.', moderation);
				await acknowledgeNag(reminderId, [userId]);
				return reply('✓ Got it, I won\'t remind you of this again. The message stays for the others.', moderation);
			}
			doneBy = [...users.keys()];
		}
	}
	if (untilDone) await acknowledgeNag(reminderId, doneBy);

	await interaction.deferUpdate();
	await interaction.deleteReply();
	const notice = await interaction.followUp({ content: '✓ Done', components: [buttonRow(undoDoneButton(reminderId))], flags: MessageFlags.Ephemeral });
	setTimeout(() => {
		interaction.deleteReply(notice).catch(err => logDebug(`msg="couldn't hide undo" error="${ stringify(err) }"`));
	}, HIDE_UNDO_AFTER).unref();
}

export async function undoDone(interaction: ButtonInteraction, reminderId: string) {
	const userId = interaction.user.id;
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isModerated || (!reminder.receiverIds.includes(userId) && reminder.mention !== userId)) {
		await interaction.reply({ content: '⌛ This reminder doesn\'t exist anymore, or it was canceled by a moderator.', flags: MessageFlags.Ephemeral });
		return;
	}

	const inGuild = interaction.inGuild();
	const isShared = inGuild && reminder.sendInOriginalChannel && reminder.receiverIds[0] === userId;
	const users = isShared ? reminder.receiverIds : [userId];
	// already the next date if recurring
	const dueAt = reminder.isComplete ? reminder.reminderDate : undefined;
	await interaction.deferUpdate();
	const message = await interaction.followUp({
		...createMessage(reminder, {
			tags: inGuild ? users.map(id => `<@${ id }>`) : [],
			isHidden: inGuild && Boolean(reminder.isPrivate) && !reminder.sendInOriginalChannel,
			presets: users.length === 1 ? await getSnoozePresets(users) : undefined,
			dueAt,
		}),
		allowedMentions: { users, parse: [] },
		flags: MessageFlags.SuppressNotifications,
	});
	if (reminder.untilDone) {
		const nag = { nextAt: new Date(Date.now() + NAG_INTERVAL), dueAt: dueAt ?? new Date(), count: 0, pending: users.filter(id => reminder.receiverIds.includes(id)), messages: {} };
		await resumeNag(reminderId, nag, inGuild ? 'channel' : userId, { channelId: interaction.channelId, messageId: message.id });
	}
	await interaction.deleteReply();
}
