import { ApplicationIntegrationType, InteractionContextType } from 'discord.js';

// Commands for personal reminders can be used everywhere, even if the bot is only installed to a user
export const userCommandContexts = [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel];
export const userCommandInstalls = [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall];
