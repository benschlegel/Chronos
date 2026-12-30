import { ActivityType, Client, GatewayIntentBits, Partials } from 'discord.js';

export const client = new Client({
	intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
	// needed for uncached DM channels
	partials: [Partials.Channel],
	presence: { activities: [{ name: 'the clock - /remindme', type: ActivityType.Watching }] },
});
