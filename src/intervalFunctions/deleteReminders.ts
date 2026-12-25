import { deleteOldReminders } from '../utils/databaseAcces';
import { stringify } from '../utils/functions';
import { logDebug, logError } from '../utils/logHelpers';

export async function deleteReminders() {
	try {
		const { deletedCount } = await deleteOldReminders();
		if (deletedCount > 0) logDebug(`msg="deleted old reminders" data="${ deletedCount }"`);
	} catch (err) {
		logError(`msg="couldn't delete old reminders" error="${ stringify(err) }"`);
	}
}
