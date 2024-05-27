import { minutesToMs, secondsToMs } from '../utils/functions';
import { logInfo } from '../utils/logHelpers';
import { checkPing } from './checkPing';
import { checkUptime } from './checkUptime';
import { deleteReminders } from './deleteReminders';
import { checkWsStatus } from './wsStatus';

const deleteInterval = minutesToMs(10);
const wsInterval = minutesToMs(1);
const pingInterval = secondsToMs(5);
const checkAliveInterval = secondsToMs(30);

export function registerIntervals() {
	// Other intervals
	setInterval(deleteReminders, deleteInterval);
	setInterval(checkUptime, checkAliveInterval);
	setInterval(checkPing, pingInterval);
	setInterval(checkWsStatus, wsInterval);

	// Log registered intervals
	logInfo(`type="config" msg="delete interval" data="${ deleteInterval }ms"`);
	logInfo(`type="config" msg="check alive and restart interval" data="${ checkAliveInterval }ms"`);
	logInfo(`type="config" msg="ping interval" data="${ pingInterval }ms"`);
	logInfo(`type="config" msg="ws status interval" data="${ wsInterval }ms"`);
}
