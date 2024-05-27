import { CacheType, Client, Interaction, InteractionType } from 'discord.js';
import { logTrace, logError, logWarn, logBanner, logInfo } from './logHelpers';
import { stringify } from './functions';
import chalk from 'chalk';
import { ButtonCustomID, ModalCustomID } from '../types';
import { addRemindee } from '../buttonEvents/addRemindee';
import { editReminder } from '../buttonEvents/editReminder';
import { toggleDelivery } from '../buttonEvents/toggleDelivery';
import { cancelReminder } from '../buttonEvents/cancelReminder';
import { refreshReminder } from '../buttonEvents/refreshReminder';
import { previousPage } from '../buttonEvents/listPage/previousPage';
import { nextPage } from '../buttonEvents/listPage/nextPage';
import { refreshList } from '../buttonEvents/listPage/refreshList';
import { deleteReminderMessage } from '../buttonEvents/sentReminder/deleteReminder';
import { activeReminderAmountGauge, userbaseGauge } from '../monitoring/prometheus';
import { getGlobalActiveDocuments, getUserbaseSize } from './databaseAcces';

/**
 * Handles events like debug and error and logs them accordingly
 * @param client client to handle events for
 */
export function handleBotEvents(client: Client<boolean>) {
	client.on('debug', (message) => {
		logTrace(`type=clientDebug msg="${ stringify(message) }"`);
	});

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

	client.rest.on('restDebug', (message: any) => {
		logTrace(`type=restDebug msg="${ stringify(message) }"`);
	});

	client.rest.on('rateLimited', (message: any) => {
		logWarn(`msg="rate limited!" data="${ stringify(message) }"`);
	});
}

/**
 * Event that gets fired a single time once the bot is ready
 * @param client instance of bot that is ready
 */
export function handleBotReady(client: Client<true>) {
	logInfo(`msg="Ready! Logged in as ${chalk.bgYellow(client.user.tag)}"`);
	if (globalThis.process.env.DEV && globalThis.process.env.DEV === 'true') {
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
 * Handles all interactions (button events, commands, modals)
 * @param interaction incoming interaction
 * @param client client the interaction came from
 */
export async function handleBotInteraction(interaction: Interaction<CacheType>, client: Client<boolean>) {
	// Handle button events
	// TODO: switch case-ify
	// TODO: move button, command and modal handler in own files
	if (interaction.isButton()) {
		if (interaction.customId === 'add-remindee' as ButtonCustomID) {
			await addRemindee(interaction);
		} else if (interaction.customId === 'edit-reminder' as ButtonCustomID) {
			await editReminder(interaction);
		} else if (interaction.customId === 'toggle-delivery' as ButtonCustomID) {
			await toggleDelivery(interaction);
		} else if (interaction.customId === 'cancel-reminder' as ButtonCustomID) {
			await cancelReminder(interaction);
		} else if (interaction.customId === 'refresh-reminder' as ButtonCustomID) {
			await refreshReminder(interaction);
		} else if (interaction.customId === 'previous-page' as ButtonCustomID) {
			await previousPage(interaction);
		} else if (interaction.customId === 'next-page' as ButtonCustomID) {
			await nextPage(interaction);
		} else if (interaction.customId === 'refresh-page' as ButtonCustomID) {
			await refreshList(interaction);
		} else if (interaction.customId === 'delete-reminder' as ButtonCustomID) {
			await deleteReminderMessage(interaction);
		}
	}

	// Gets executed after modal submit
	if (interaction.type === InteractionType.ModalSubmit) {
		if (interaction.customId === 'text-option-modal' as ModalCustomID) {
			//
		}
	}
	if (!interaction.isCommand()) return;

	const command = client.slashCommands.get(interaction.commandName);

	if (!command) return;

	try {
		await command.execute(interaction as any);
	} catch (error) {
		logError(`msg="There was an error while executing this command!" command="${ command.command?.name }" error="${ JSON.stringify(error).replaceAll('"', '\'') }"`);
		await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
	}
}

/**
 * Handle general program startup (logs, prometheus, etc)
 */
export function handleInit() {
	logTrace(`msg="Node.js version: ${ process.version }"`);
	logTrace(`msg"Package versions: ${ stringify(process.versions) }"`);

	// Set prometheus defaults
	// Get docs and set them via prometheus
	getGlobalActiveDocuments().then((count) => {
		activeReminderAmountGauge.set(count);
	});

	getUserbaseSize().then((res) => {
		const arr = res.toArray();
		arr.then((doc) => {
			const size = doc.length > 0 ? doc[0]['size'] : 0;
			userbaseGauge.set(size);
		});
	});
}
