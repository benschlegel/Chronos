import { logTrace } from '../utils/logHelpers';
import { client } from '../client';
import { Status } from 'discord.js';

export function checkWsStatus() {
	const clientStatus = client.ws.status;
	logTrace(`msg="websocket status:" data="${Status[clientStatus]}" dataRaw="${clientStatus}"`);
}
