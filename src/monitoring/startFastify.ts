import { stringify } from '../functions';

// eslint-disable-next-line @typescript-eslint/no-var-requires
// Require the framework and instantiate it
import fastify from 'fastify';

export const server = fastify();

// Declare a route
server.get('/', async (request, reply) => {
	console.log('Request: ' + request);
	return { hello: 'world' };
});

// Run the server!
const start = async () => {
	try {
		await server.listen({ port: 80 });
	} catch (err) {
		console.log('error: ' + stringify);
		process.exit(1);
	}
};
start();
