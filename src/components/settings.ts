import { ActionRowBuilder, StringSelectMenuBuilder } from 'discord.js';
import { SelectCustomID } from '../types';
import { getUserSettings } from '../utils/databaseAcces';
import { UserSettings } from '../utils/DBTypes';
import { resolveTimezone } from '../utils/reminders';
import { getSnoozePresets } from '../utils/snooze';
import { formatClock } from '../utils/time';
import { editSettingButton, toggleSettingButton } from './buttons';
import { createContainer, layoutMessage, textBlock, textWithButton } from './layout';

export type SettingToggle = keyof Pick<UserSettings, 'is12Hour' | 'isPrivateByDefault' | 'isUntilDoneByDefault'>;
export type EditableSetting = 'timezone' | 'snooze' | 'summary';

export function timezoneSelect(timezones: string[], is12Hour = false) {
	const now = new Date();
	const customId: SelectCustomID = 'select-timezone';
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
		.setCustomId(customId)
		.setPlaceholder('Choose your timezone…')
		.addOptions(timezones.map(name => ({ label: name.replaceAll('_', ' '), description: `It's ${ formatClock(now, name, is12Hour) } there`, value: name }))));
}

export async function renderSettings(userId: string) {
	const [{ timezone, is12Hour }, settings, presets] = await Promise.all([resolveTimezone(userId), getUserSettings(userId), getSnoozePresets([userId])]);
	const clock = (date: Date) => formatClock(date, timezone, is12Hour);
	const summary = settings?.summary ? `Every day at ${ clock(settings.summary.nextAt) }` : 'Off';
	const toggle = (key: SettingToggle, isOn: boolean, title: string, description: string) => textWithButton(`**${ title }**\n${ description }`, toggleSettingButton(key, isOn));

	return layoutMessage(createContainer()
		.addTextDisplayComponents(textBlock('### ⚙️ Your settings'))
		.addSectionComponents(
			textWithButton(`**🌍 Timezone**\n${ timezone }, where it's ${ clock(new Date()) }`, editSettingButton('timezone')),
			textWithButton(`**💤 Snooze buttons**\n${ presets.map(({ label }) => label).join(' · ') }`, editSettingButton('snooze')),
			textWithButton(`**🗞️ Daily summary**\n${ summary }`, editSettingButton('summary')),
			toggle('is12Hour', is12Hour, '🕐 12-hour clock', 'Used for suggestions and when editing, e.g. 6:00 pm'),
			toggle('isPrivateByDefault', Boolean(settings?.isPrivateByDefault), '🔒 Private by default', 'Hides new reminders from others, unless they are sent in a channel'),
			toggle('isUntilDoneByDefault', Boolean(settings?.isUntilDoneByDefault), '🔔 Remind until done by default', 'Reminds you every 10 minutes until you press "Done"'),
		));
}
