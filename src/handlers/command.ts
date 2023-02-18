/* eslint-disable @typescript-eslint/no-var-requires */
import { Client, Routes, SlashCommandBuilder } from 'discord.js';
import { REST } from '@discordjs/rest';
import { readdirSync } from 'fs';
import { join } from 'path';
import { SlashCommand } from '../types';
import { stringify } from '../functions';
import * as listReminders from '../commands/listReminders';
import * as remindme from '../commands/listReminders';
import * as showReminder from '../commands/listReminders';
const process = require('process');

module.exports = (client : Client) => {
	const slashCommands : SlashCommandBuilder[] = [];

	// TODO: add new commands here
	const commands = [listReminders, remindme, showReminder];

	for (const command of commands.map(c => c.default)) {
		slashCommands.push(command.command);
		client.slashCommands.set(command.command.name, command);
	}


	// const slashCommandsDir = join(__dirname, '../commands');
	// readdirSync(slashCommandsDir).forEach(file => {
	// 	if (!file.endsWith('.ts')) return;
	// 	const command : SlashCommand = require(`${slashCommandsDir}/${file}`).default;
	// 	slashCommands.push(command.command);
	// 	client.slashCommands.set(command.command.name, command);
	// });


	const rest = new REST({ version: '10' }).setToken(process.env['TOKEN']);

	// deploy commands
	(async () => {
		try {
			console.log(`level=info msg="Started refreshing ${slashCommands.length} application (/) commands."`);

			// The put method is used to fully refresh all commands in the guild with the current set
			const data: any = await rest.put(
				Routes.applicationCommands(process.env['CLIENT_ID']),
				{ body: slashCommands.map(command => command.toJSON()) },
			);

			console.log(`level=info msg="Successfully reloaded ${data.length} application (/) commands."`);
		} catch (error) {
			// And of course, make sure you catch and log any errors!
			console.log('level=error msg="something went wrong while executing a command" error="' + stringify(error) + '"');
		}
	})();
};
