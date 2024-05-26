import chalk from 'chalk';

/**
 * Logs with info level (handles level + colors)
 * @param message message to log
 */
export function logInfo(message: string) {
	let logMessage = message;
	if (message.includes('msg=')) {
		const msgRegex = /msg="(.[^"]+)"/;
		logMessage = message.replace(msgRegex, `msg="${chalk.blue('$1')}"`);
	}
	console.log(`${chalk.bgGreen('level=info')} ${logMessage}`);
}

/**
 * Logs with trace level (handles level + colors)
 * @param message message to log
 */
export function logTrace(message: string) {
	console.log(chalk.gray(`level=trace ${message}`));
}

/**
 * Logs with debug level (handles level + colors)
 * @param message message to log
 */
export function logDebug(message: string) {
	console.log(`level=debug ${message}`);
}

/**
 * Logs with error level (handles level + colors)
 * @param message message to log
 */
export function logError(message: string) {
	console.log(`level=error ${message}`);
}

/**
 * Logs with warn level (handles level + colors)
 * @param message message to log
 */
export function logWarn(message: string) {
	console.log(`level=warn ${message}`);
}

/**
 * Prints ascii art banner with color
 * @param message ascii art to print as banner
 */
export function logBanner(message: string) {
	console.log(chalk.yellow(message));
}
