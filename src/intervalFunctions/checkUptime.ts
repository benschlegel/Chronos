import { uptimeGauge } from '../monitoring/prometheus';
import { logTrace } from '../utils/logHelpers';
import { client } from '../client';

export function checkUptime() {
	logTrace(`msg="last alive at" data="${ client.readyAt?.toLocaleString() }"`);
	// Set uptime
	if (client.uptime) {
		uptimeGauge.set(client.uptime);
	} else {
		// If no uptime found, set to 0
		uptimeGauge.set(0);
	}
}
