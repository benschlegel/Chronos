import { client } from '../client';
import { heartbeatGauge } from '../monitoring/prometheus';

export function checkPing() {
	heartbeatGauge.set(client.ws.ping);
}
