import { SlashCommandBuilder, CommandInteraction, Collection, PermissionResolvable, Message, AutocompleteInteraction, ChatInputCommandInteraction, ActionRowData, APIActionRowComponent, APIMessageActionRowComponent, JSONEncodable } from 'discord.js';

export interface SlashCommand {
    command: SlashCommandBuilder | any,
    execute: (interaction : ChatInputCommandInteraction) => void,
    autocomplete?: (interaction: AutocompleteInteraction) => void,
    cooldown?: number // in seconds
}

export interface Command {
    name: string,
    execute: (message: Message, args: Array<string>) => void,
    permissions: Array<PermissionResolvable>,
    aliases: Array<string>,
    cooldown?: number,
}

interface GuildOptions {
    prefix: string,
}

export type GuildOption = keyof GuildOptions
export interface BotEvent {
    name: string,
    once?: boolean | false,
    execute: (...args: any) => void
}

declare global {
    namespace NodeJS {
        interface ProcessEnv {
            TOKEN: string,
            CLIENT_ID: string,
            PREFIX: string,
            MONGO_URI: string,
            MONGO_DATABASE_NAME: string
        }
    }
}

declare module 'discord.js' {
    export interface Client {
        slashCommands: Collection<string, SlashCommand>
        commands: Collection<string, Command>,
        cooldowns: Collection<string, number>
    }
}

export type componentParamType = (APIActionRowComponent<APIMessageActionRowComponent> | JSONEncodable<APIActionRowComponent<APIMessageActionRowComponent>> | ActionRowData<any>)[] | undefined

export type ButtonCustomID = 'add-remindee' | 'edit-reminder' | 'cancel-reminder' | 'toggle-delivery' | 'refresh-reminder'
                            | 'previous-page' | 'next-page' | 'refresh-page' | 'delete-reminder';

export type ModalCustomID = 'text-option-modal'

// Define types/keys for process.env
declare module 'bun' {
	interface Env {
		TOKEN: string;
		CLIENT_ID: string;
		MONGO_URI: string;
		DEV?: string;
	}
}
