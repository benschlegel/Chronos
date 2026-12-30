import { ActionRowBuilder, StringSelectMenuBuilder } from 'discord.js';
import { SelectCustomID } from '../types';
import { getUserSettings, updateUserSettings } from '../utils/databaseAcces';
import { stringify } from '../utils/functions';
import { logWarn } from '../utils/logHelpers';
import { COMMON_TIMEZONES, formatClock } from '../utils/time';
import { buttonRow, wikiButton } from './buttons';
import { createContainer, LayoutMessage, layoutMessage, textBlock } from './layout';

function renderWelcome(timezone: string) {
	const now = new Date();
	const customId: SelectCustomID = 'select-timezone';
	const select = new StringSelectMenuBuilder()
		.setCustomId(customId)
		.setPlaceholder('Choose your timezone…')
		.addOptions(COMMON_TIMEZONES.map(name => ({ label: name.replaceAll('_', ' '), description: `It's ${ formatClock(now, name) } there`, value: name })));
	return layoutMessage(createContainer().addTextDisplayComponents(textBlock([
		'### 👋 Welcome to Chronos!',
		`I'm using **${ timezone }** time, where it's ${ formatClock(now, timezone) }. If that's wrong, choose yours below or search for a city with \`/timezone\`. Your reminder can be moved along with it.`,
		'-# See everything I can do with `/help`, or in the wiki.',
	].join('\n'))), [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select), buttonRow(wikiButton('home', 'Open the wiki'))]);
}

export async function welcomeUser(userId: string, timezoneHint: string | undefined, send: (message: LayoutMessage) => Promise<unknown>) {
	if (!timezoneHint) return;
	try {
		if ((await getUserSettings(userId))?.isWelcomed) return;
		await updateUserSettings(userId, { isWelcomed: true });
		await send(renderWelcome(timezoneHint));
	} catch (err) {
		logWarn(`msg="couldn't welcome user" error="${ stringify(err) }"`);
	}
}
