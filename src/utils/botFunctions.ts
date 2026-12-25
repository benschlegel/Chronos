import chalk from 'chalk';
import { Client } from 'discord.js';
import { config } from '../config';
import { stringify } from './functions';
import { logBanner, logError, logInfo, logTrace, logWarn } from './logHelpers';

/**
 * Handles events like debug and error and logs them accordingly
 * @param client client to handle events for
 */
export function handleBotEvents(client: Client<boolean>) {
	if (config.isDebug) {
		client.on('debug', (message) => {
			logTrace(`type=clientDebug msg="${ stringify(message) }"`);
		});
	}

	client.on('error', (message) => {
		logError(`type=clientError msg="${ stringify(message) }"`);
	});

	client.on('shardError', (message) => {
		logError(`type=shardError msg="${ stringify(message) }"`);
	});

	client.on('invalidated', () => {
		logError('type=invalidated');
	});

	client.on('shardDisconnect', (message) => {
		logError(`type=shardDisconnect msg="${ stringify(message) }"`);
	});

	client.rest.on('rateLimited', (message) => {
		logWarn(`msg="rate limited!" data="${ stringify(message) }"`);
	});
}

/**
 * Event that gets fired a single time once the bot is ready
 * @param client instance of bot that is ready
 */
export function handleBotReady(client: Client<true>) {
	logInfo(`msg="Ready! Logged in as ${chalk.bgYellow(client.user.tag)}"`);
	if (config.isDev) {
		logBanner(`
	   ______   __  __   ____     ____     _   __   ____     _____             ____     ______   _    __
	  / ____/  / / / /  / __ \\   / __ \\   / | / /  / __ \\   / ___/            / __ \\   / ____/  | |  / /
	 / /      / /_/ /  / /_/ /  / / / /  /  |/ /  / / / /   \\__ \\   ______   / / / /  / __/     | | / /
	/ /___   / __  /  / _, _/  / /_/ /  / /|  /  / /_/ /   ___/ /  /_____/  / /_/ /  / /___     | |/ /
	\\____/  /_/ /_/  /_/ |_|   \\____/  /_/ |_/   \\____/   /____/           /_____/  /_____/     |___/


		`);
	} else {
		logBanner(`
		 ______   __  __   ____     ____     _   __   ____     _____
		/ ____/  / / / /  / __ \\   / __ \\   / | / /  / __ \\   / ___/
	 / /      / /_/ /  / /_/ /  / / / /  /  |/ /  / / / /   \\__ \\
	/ /___   / __  /  / _, _/  / /_/ /  / /|  /  / /_/ /   ___/ /
	\\____/  /_/ /_/  /_/ |_|   \\____/  /_/ |_/   \\____/   /____/

		`);
	}
}

/**
 * Handle general program startup logs
 */
export function handleInit() {
	logTrace(`msg="Bun version: ${ process.versions['bun'] }"`);
	logInfo(`type="config" msg="default timezone" data="${ config.defaultTimezone }"`);
}
