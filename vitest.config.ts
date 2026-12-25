import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		exclude: [...configDefaults.exclude],
		setupFiles: ['tests/vitest.setup.ts'],
		environment: 'node',
		// The first run downloads a MongoDB binary
		hookTimeout: 60_000,
		env: {
			// Log tests check for colors, which chalk disables if there is no terminal
			FORCE_COLOR: '1',
			TOKEN: 'test-token',
			DEFAULT_TIMEZONE: 'Europe/Vienna',
			DEV: 'false',
		},
		coverage: {
			reporter: ['text', 'json', 'html'],
		},

		globals: true,
	},
});
