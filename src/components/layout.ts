import { ActionRowBuilder, ButtonBuilder, ButtonInteraction, ContainerBuilder, MessageFlags, MessagePayload, ModalMessageModalSubmitInteraction, SectionBuilder, StringSelectMenuBuilder, StringSelectMenuInteraction, TextDisplayBuilder } from 'discord.js';
import { accentColor } from '../utils/constants';

type Row = ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>;

export const textBlock = (content: string) => new TextDisplayBuilder().setContent(content);
export const textWithButton = (content: string, button: ButtonBuilder) => new SectionBuilder().addTextDisplayComponents(textBlock(content)).setButtonAccessory(button);
export const createContainer = () => new ContainerBuilder().setAccentColor(Number(`0x${ accentColor.slice(1) }`));

/**
 * Creates a message that only consists of components, instead of a text and embeds.
 * Not used for reminders that are due, because push notifications show the text of a message.
 */
export function layoutMessage(container: ContainerBuilder, rows: Row[] = []) {
	if (rows.length > 0) container.addActionRowComponents(rows);
	return { components: [container], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };
}

export type LayoutMessage = ReturnType<typeof layoutMessage>;

export const noticeMessage = (content: string) => layoutMessage(createContainer().addTextDisplayComponents(textBlock(content)));

/** Only visible to the user */
export const asPrivate = (message: LayoutMessage) => ({ ...message, flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const });

/**
 * Replaces a message, which might still use a text and embeds. Discord rejects the update if they aren't removed.
 */
export async function updateLayout(interaction: ButtonInteraction | StringSelectMenuInteraction | ModalMessageModalSubmitInteraction, message: LayoutMessage) {
	const payload = MessagePayload.create(interaction, { ...message, embeds: [] }).resolveBody();
	// discord.js would send an empty text instead, but it has to be null
	Object.assign(payload.body!, { content: null });
	await interaction.update(payload);
}
