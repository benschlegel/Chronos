import { manualHeartbeatGauge } from '../monitoring/prometheus';
import { client } from '../index';

export async function checkPing() {
	const ping = client.ws.ping;
	manualHeartbeatGauge.set(ping);
}
