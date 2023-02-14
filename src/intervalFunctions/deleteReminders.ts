import { deleteOldReminders } from '../utils/databaseAcces';

export async function deleteReminders() {
	console.log('level=debug msg="deleting old reminders..."');
	deleteOldReminders();
}
