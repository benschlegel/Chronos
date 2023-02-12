import { EmbedBuilder } from 'discord.js';
import { backgroundColor } from '../utils/constants';

const OriginalReminderEmbed = new EmbedBuilder()
	.setAuthor({ name: 'Chronos by Ben' })
	.setThumbnail('https://cdn.discordapp.com/attachments/231694896669523969/1061725194307260526/Artboard_1.png')
	.setColor(backgroundColor)
	;

export {
	OriginalReminderEmbed as OriginalReminderEmbed,
};
