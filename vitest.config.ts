import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		exclude:[
			...configDefaults.exclude,
			'src/monitoring/prometheus.ts',
			// 'src/utils/tests/functions.test.ts',
		],
		setupFiles: ['tests/vitest.setup.ts'],
		environment: 'node',
		coverage: {
			reporter: ['text', 'json', 'html'],
		},

		globals: true,
	},
});
