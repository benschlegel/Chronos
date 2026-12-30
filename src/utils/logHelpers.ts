import chalk from 'chalk';

export function logInfo(message: string) {
	const valueRegex = /([a-zA-Z]+)="(.[^"]+)"/g;
	const highlighted = message.replace(valueRegex, `$1="${chalk.green('$2')}"`);

	const logMessage = `${chalk.bgGreen('level="info"')} ${highlighted}`;
	console.log(logMessage);
	return logMessage;
}

export function logTrace(message: string) {
	const logMessage = chalk.gray(`level="trace" ${message}`);
	console.log(logMessage);
	return logMessage;
}

export function logDebug(message: string) {
	const valueRegex = /([a-zA-Z]+)="(.[^"]+)"/g;
	const highlighted = message.replace(valueRegex, `$1="${chalk.yellow('$2')}"`);

	const logMessage = `${chalk.bgYellow('level="debug"')} ${highlighted}`;
	console.log(logMessage);
	return logMessage;
}

export function logError(message: string) {
	const logMessage = `${chalk.bgRed('level="error"')} ${message}`;
	console.log(logMessage);
	return logMessage;
}

export function logWarn(message: string) {
	const logMessage = `level="warn" ${message}`;
	console.log(logMessage);
	return logMessage;
}

export function logBanner(message: string) {
	const logMessage = chalk.yellow(message);
	console.log(logMessage);
	return logMessage;
}
