import { Client, Collection } from 'discord.js';
import dailySummary from '../commands/dailySummary';
import help from '../commands/help';
import listReminders from '../commands/listReminders';
import remindMessage from '../commands/remindMessage';
import remindme from '../commands/remindme';
import serverSettings from '../commands/serverSettings';
import showReminder from '../commands/showReminder';
import snoozePresets from '../commands/snoozePresets';
import timezone from '../commands/timezone';
import { MessageCommand, SlashCommand } from '../types';
import { stringify } from '../utils/functions';
import { logError, logInfo } from '../utils/logHelpers';

// Add new commands here
export const slashCommands = new Collection<string, SlashCommand>(
	[dailySummary, help, listReminders, remindme, serverSettings, showReminder, snoozePresets, timezone].map(command => [command.command.name, command]),
);
export const messageCommands = new Collection<string, MessageCommand>(
	[remindMessage].map(command => [command.command.name, command]),
);

export function getCommandData() {
	return [...slashCommands.values(), ...messageCommands.values()].map(({ command }) => command.toJSON());
}

/**
 * Replaces all commands registered on discord with the current ones
 */
export async function deployCommands(client: Client<true>) {
	try {
		const deployed = await client.application.commands.set(getCommandData());
		logInfo(`msg="Successfully reloaded ${ deployed.size } application commands." data="${ deployed.size }"`);
	} catch (error) {
		logError(`msg="couldn't deploy commands" error="${ stringify(error) }"`);
	}
}
