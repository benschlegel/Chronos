import { Client, SeparatorBuilder } from 'discord.js';
import { buttonRow, feedbackButton, openListButton, wikiButton } from './buttons';
import { createContainer, layoutMessage, textBlock } from './layout';
import { KOFI_URL, SUPPORT_SERVER_URL, wikiLinks } from '../utils/constants';

export function mentionCommand(client: Client, name: string) {
	const command = client.application?.commands.cache.find(({ name: commandName }) => commandName === name.split(' ')[0]);
	return command ? `</${ name }:${ command.id }>` : `\`/${ name }\``;
}

export function renderHelp(client: Client) {
	const command = (name: string) => mentionCommand(client, name);
	const sections = [
		[
			'### ⏰ Create',
			`${ command('remindme') } – write your reminder alongside the date:`,
			'> water plants tomorrow at 6pm',
			'> standup every weekday at 9:30 until june',
			'Or right-click a message → Apps → **Remind me about this**, or simply write me a DM.',
			'In a server, use the `private` option to hide it from others.',
		],
		[
			'### 🔔 Receive',
			'**Snooze** it or press **✓ Done**. Important? Choose **Remind until done** and the reminders keep coming.',
			'In a channel, others can join with **Remind me as well**.',
		],
		[
			'### 📚 Manage',
			`${ command('list-reminders') } – edit, skip, cancel, or bring back something that's done`,
			'Press **More** on a reminder to also be reminded earlier, e.g. 1 hour before.',
			`${ command('show-reminder') } – search for a single reminder`,
			`${ command('daily-summary enable') } – what's coming up, every day via DM`,
			'On your phone? Send me `list`, `upcoming` or `settings` as a DM, no command needed.',
		],
		[
			'### ⚙️ Customize',
			`${ command('settings') } – everything in one place`,
			`${ command('timezone') } – so 9am is *your* 9am`,
			`${ command('snooze-presets') } – your own snooze buttons`,
			`${ command('server-settings show') } – for server admins`,
			`${ command('server-reminders') } – for moderators`,
		],
	];

	const container = createContainer().addTextDisplayComponents(textBlock(`## 👋 Hi, I'm Chronos\nSet easy and convenient reminders using natural language. All dates, commands and tips are available in the **[wiki](${ wikiLinks.home })**.`));
	for (const lines of sections) {
		container.addSeparatorComponents(new SeparatorBuilder()).addTextDisplayComponents(textBlock(lines.join('\n')));
	}
	container.addTextDisplayComponents(textBlock(`-# Need help? Join the [support server](${ SUPPORT_SERVER_URL }) · Enjoying Chronos? Support it on [Ko-fi](${ KOFI_URL })`));
	return layoutMessage(container, [buttonRow(wikiButton('home', 'Open the wiki'), openListButton(), feedbackButton())]);
}
