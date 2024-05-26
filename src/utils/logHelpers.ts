import chalk from 'chalk';

/**
 * Logs with info level (handles level + colors)
 * @param message message to log
 * @returns formatted string (used for testing)
 */
export function logInfo(message: string) {
	let logMessage = message;

	// Highlight any value in first pass (e.g. key="value", highlight 'value' using chalk)
	const valueRegex = /([a-zA-Z]+)="(.[^"]+)"/g;
	logMessage = message.replace(valueRegex, `$1="${chalk.green('$2')}"`);

	// Highlight special keys
	if (message.includes('msg=')) {
		// TODO: figure out why this doesn't override
		const msgRegex = /msg="(.[^"]+)"/;
		false && (logMessage = logMessage.replace(msgRegex, `msg="${chalk.blue('$1')}"`));
	}

	// Log formatted message to console
	logMessage = `${chalk.bgGreen('level="info"')} ${logMessage}`;
	console.log(logMessage);
	return logMessage;
}

/**
 * Logs with trace level (handles level + colors)
 * @param message message to log
 * @returns formatted string (used for testing)
 */
export function logTrace(message: string) {
	const logMessage = chalk.gray(`level="trace" ${message}`);
	console.log(logMessage);
	return logMessage;
}

/**
 * Logs with debug level (handles level + colors)
 * @param message message to log
 * @returns formatted string (used for testing)
 */
export function logDebug(message: string) {
	let logMessage = message;

	// Highlight any value in first pass (e.g. key="value", highlight 'value' using chalk)
	const valueRegex = /([a-zA-Z]+)="(.[^"]+)"/g;
	logMessage = message.replace(valueRegex, `$1="${chalk.yellow('$2')}"`);

	// Log formatted message to console
	logMessage = `${chalk.bgYellow('level="debug"')} ${logMessage}`;
	console.log(logMessage);
	return logMessage;
}

/**
 * Logs with error level (handles level + colors)
 * @param message message to log
 * @returns formatted string (used for testing)
 */
export function logError(message: string) {
	const logMessage = `${chalk.bgRed('level="error"')} ${message}`;
	console.log(logMessage);
	return logMessage;
}

/**
 * Logs with warn level (handles level + colors)
 * @param message message to log
 * @returns formatted string (used for testing)
 */
export function logWarn(message: string) {
	const logMessage = `level="warn" ${message}`;
	console.log(logMessage);
	return logMessage;
}

/**
 * Prints ascii art banner with color
 * @param message ascii art to print as banner
 * @returns formatted string (used for testing)
 */
export function logBanner(message: string) {
	const logMessage = chalk.yellow(message);
	console.log(logMessage);
	return logMessage;
}
