import { logError } from './utils/logHelpers';
import { isValidTimezone } from './utils/time';

// CLIENT_ID is no longer needed, the application id is known after logging in
const REQUIRED_KEYS = ['TOKEN', 'MONGO_URI'] as const;

const env = globalThis.process.env;

const missing = REQUIRED_KEYS.filter(key => !env[key]);
if (missing.length > 0) {
	logError(`msg="missing environment variables, check your .env file" missing="${ missing.join(', ') }"`);
	process.exit(1);
}

// Falls back to the timezone of the host (can be changed via TZ)
const systemTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const defaultTimezone = env['DEFAULT_TIMEZONE'] || systemTimezone;
if (!isValidTimezone(defaultTimezone)) {
	logError(`msg="DEFAULT_TIMEZONE is not a valid timezone (expected e.g. Europe/Vienna)" value="${ defaultTimezone }"`);
	process.exit(1);
}

export const config = {
	token: env['TOKEN'] as string,
	mongoUri: env['MONGO_URI'] as string,
	isDev: env['DEV'] === 'true',
	isDebug: env['DEBUG'] === 'true',
	defaultTimezone,
	// Metrics are only available if a port is set
	metricsPort: env['METRICS_PORT'] ? Number(env['METRICS_PORT']) : undefined,
};
