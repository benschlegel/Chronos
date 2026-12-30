import { getUserSettings, updateUserSettings } from '../utils/databaseAcces';
import { stringify } from '../utils/functions';
import { logWarn } from '../utils/logHelpers';
import { formatClock, is12HourByDefault } from '../utils/time';
import { COMMON_TIMEZONES } from '../utils/timezones';
import { buttonRow, wikiButton } from './buttons';
import { createContainer, LayoutMessage, layoutMessage, textBlock } from './layout';
import { timezoneSelect } from './settings';

function renderWelcome(timezone: string) {
	const is12Hour = is12HourByDefault(timezone);
	return layoutMessage(createContainer().addTextDisplayComponents(textBlock([
		'### 👋 Welcome to Chronos!',
		`I'm using **${ timezone }** time, where it's ${ formatClock(new Date(), timezone, is12Hour) }. If that's wrong, choose yours below or search for a city with \`/timezone\`. Your reminder can be moved along with it.`,
		'-# See everything I can do with `/help`, or in the wiki.',
	].join('\n'))), [timezoneSelect(COMMON_TIMEZONES, is12Hour), buttonRow(wikiButton('home', 'Open the wiki'))]);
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
