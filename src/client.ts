import { ActivityType, Client, GatewayIntentBits, Partials } from 'discord.js';

// None of these intents are privileged. The content of DMs is always available to the bot,
// so neither 'MessageContent' nor 'GuildMembers' are required.
export const client = new Client({
	intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
	// Required to receive messages from DM channels that aren't cached yet
	partials: [Partials.Channel],
	presence: { activities: [{ name: 'the clock - /remindme', type: ActivityType.Watching }] },
});
