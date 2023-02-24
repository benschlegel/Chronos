import { EmbedBuilder } from 'discord.js';
import { backgroundColor } from '../utils/constants';

const OriginalReminderEmbed = new EmbedBuilder()
	.setAuthor({ name: 'Chronos by Ben' })
	.setThumbnail('https://i.imgur.com/zDUSxYY.png')
	.setColor(backgroundColor)
	;

export {
	OriginalReminderEmbed as OriginalReminderEmbed,
};
