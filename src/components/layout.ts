import { ActionRowBuilder, ButtonBuilder, ButtonInteraction, ContainerBuilder, MessageFlags, MessagePayload, ModalMessageModalSubmitInteraction, SectionBuilder, StringSelectMenuBuilder, StringSelectMenuInteraction, TextDisplayBuilder } from 'discord.js';
import { accentColor } from '../utils/constants';
import { truncate } from '../utils/functions';

type Row = ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>;

export const textBlock = (content: string) => new TextDisplayBuilder().setContent(content);
export const textWithButton = (content: string, button: ButtonBuilder) => new SectionBuilder().addTextDisplayComponents(textBlock(content)).setButtonAccessory(button);
export const createContainer = () => new ContainerBuilder().setAccentColor(Number(`0x${ accentColor.slice(1) }`));

const MAX_HEADING_LENGTH = 80;

export function reminderHeading(icon: string, content: string, maxLength = 1500) {
	const text = truncate(content || 'Reminder', maxLength);
	const isShort = text.length <= MAX_HEADING_LENGTH && !text.includes('\n');
	return `${ isShort ? '# ' : '' }${ icon } ${ text }`;
}

export function layoutMessage(container: ContainerBuilder, rows: Row[] = []) {
	if (rows.length > 0) container.addActionRowComponents(rows);
	return { components: [container], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };
}

export type LayoutMessage = ReturnType<typeof layoutMessage>;

export const noticeMessage = (content: string) => layoutMessage(createContainer().addTextDisplayComponents(textBlock(content)));

export const asPrivate = (message: LayoutMessage) => ({ ...message, flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const });

export async function updateLayout(interaction: ButtonInteraction | StringSelectMenuInteraction | ModalMessageModalSubmitInteraction, message: LayoutMessage) {
	const payload = MessagePayload.create(interaction, { ...message, embeds: [] }).resolveBody();
	// null removes the old text
	Object.assign(payload.body!, { content: null });
	await interaction.update(payload);
}
