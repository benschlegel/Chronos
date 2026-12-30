import { ApplicationIntegrationType, InteractionContextType } from 'discord.js';

export const userCommandContexts = [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel];
export const userCommandInstalls = [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall];
