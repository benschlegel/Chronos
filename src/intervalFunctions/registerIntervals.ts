import { logInfo } from '../utils/logHelpers';
import { checkPing } from './checkPing';
import { checkUptime } from './checkUptime';
import { deleteReminders } from './deleteReminders';

const deleteInterval = 60 * 10 * 1000;
const pingInterval = 5 * 1000;
const checkAliveInterval = 30 * 1000;

export function registerIntervals() {
	// Other intervals
	setInterval(deleteReminders, deleteInterval);
	setInterval(checkUptime, checkAliveInterval);
	setInterval(checkPing, pingInterval);

	// Log registered intervals
	logInfo(`type="config" msg="delete interval" data="${ deleteInterval }ms"`);
	logInfo(`type="config" msg="check alive and restart interval" data="${ checkAliveInterval }ms"`);
	logInfo(`type="config" msg="ping interval" data="${ pingInterval }ms"`);
}
