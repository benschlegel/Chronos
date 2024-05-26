import { logDebug } from '../utils/logHelpers';
import { deleteOldReminders } from '../utils/databaseAcces';

export async function deleteReminders() {
	logDebug('msg="deleting old reminders..."');
	deleteOldReminders();
}
