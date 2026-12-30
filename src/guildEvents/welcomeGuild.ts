import { Guild, SeparatorBuilder } from 'discord.js';
import { buttonRow, wikiButton } from '../components/buttons';
import { mentionCommand } from '../components/help';
import { createContainer, layoutMessage, textBlock } from '../components/layout';
import { canPostIn } from '../utils/functions';

export async function welcomeGuild({ client, systemChannel }: Guild) {
	if (!systemChannel || !canPostIn(systemChannel)) return;
	const command = (name: string) => mentionCommand(client, name);
	const container = createContainer()
		.addTextDisplayComponents(textBlock([
			'### 👋 Hi, I\'m Chronos',
			`Create a reminder with ${ command('remindme') }, e.g. \`game night friday at 8pm\`. Everything else is in ${ command('help') }.`,
		].join('\n')))
		.addSeparatorComponents(new SeparatorBuilder())
		.addTextDisplayComponents(textBlock(`-# For admins: choose a channel for reminders and who can mention roles with ${ command('server-settings show') }.`));
	await systemChannel.send(layoutMessage(container, [buttonRow(wikiButton('home', 'Open the wiki'), wikiButton('admins', 'Guide for admins'))]));
}
