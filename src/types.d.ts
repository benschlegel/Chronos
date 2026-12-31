import { AutocompleteInteraction, ChatInputCommandInteraction, ContextMenuCommandBuilder, MessageContextMenuCommandInteraction, SlashCommandBuilder, SlashCommandOptionsOnlyBuilder, SlashCommandSubcommandsOnlyBuilder } from 'discord.js';

export interface SlashCommand {
	command: SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder,
	execute: (interaction: ChatInputCommandInteraction) => Promise<void>,
	autocomplete?: (interaction: AutocompleteInteraction) => Promise<void>,
}

export interface MessageCommand {
	command: ContextMenuCommandBuilder,
	execute: (interaction: MessageContextMenuCommandInteraction) => Promise<void>,
}

// arguments separated by ":"
export type ButtonCustomID = 'open-settings' | 'edit-setting' | 'toggle-setting' | 'server-page' | 'offer-moderation'
	| 'add-remindee' | 'edit-reminder' | 'cancel-reminder' | 'restore-reminder' | 'toggle-delivery' | 'refresh-reminder'
	| 'card-options' | 'open-feedback' | 'moderate-reminder' | 'open-privacy' | 'delete-data' | 'snooze-menu' | 'move-reminders' | 'toggle-until-done' | 'skip-next' | 'open-reminder' | 'list-recent' | 'open-recent' | 'undo-done' | 'list-page' | 'open-list' | 'manage-reminder' | 'delete-reminder' | 'snooze' | 'snooze-custom' | 'disable-summary' | 'stop-mention';

// messages sent before v2
export type LegacyButtonCustomID = 'previous-page' | 'next-page' | 'refresh-page';

export type SelectCustomID = 'select-reminder' | 'select-timezone' | 'select-early';

export type ModalCustomID = 'edit-reminder-modal' | 'remind-message-modal' | 'snooze-modal' | 'snooze-presets-modal' | 'feedback-modal' | 'timezone-modal' | 'summary-modal';
