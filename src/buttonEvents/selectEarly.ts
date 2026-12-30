import { MessageFlags, StringSelectMenuInteraction } from 'discord.js';
import { updateLayout } from '../components/layout';
import { getCardView, renderReminderCard } from '../components/reminderCard';
import { findReminderById, setEarlyReminder } from '../utils/databaseAcces';
import { getEarlyFields } from '../utils/early';
import { notActiveText } from '../utils/reminders';

export async function selectEarly(interaction: StringSelectMenuInteraction, [reminderId]: string[]) {
	const userId = interaction.user.id;
	const minutes = Number(interaction.values[0]);
	const fail = async (content: string) => {
		await interaction.reply({ content, flags: MessageFlags.Ephemeral });
	};
	const reminder = await findReminderById(reminderId);
	if (!reminder || reminder.isComplete) return fail(notActiveText);
	if (reminder.receiverIds[0] !== userId) return fail('❌ Only the creator can change this.');

	const early = getEarlyFields(reminder, minutes);
	if (typeof early === 'string') return fail(early);
	const updated = await setEarlyReminder(reminderId, userId, early);
	if (!updated) return fail(notActiveText);
	await updateLayout(interaction, renderReminderCard(updated, getCardView(interaction), userId, undefined, true));
}
