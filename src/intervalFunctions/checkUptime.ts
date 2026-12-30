import { uptimeGauge } from '../monitoring/prometheus';
import { logTrace } from '../utils/logHelpers';
import { client } from '../client';

export function checkUptime() {
	logTrace(`msg="last alive at" data="${ client.readyAt?.toLocaleString() }"`);
	if (client.uptime) {
		uptimeGauge.set(client.uptime);
	} else {
		uptimeGauge.set(0);
	}
}
