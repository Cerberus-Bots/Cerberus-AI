import { ActivityType, Client, GatewayIntentBits } from 'discord.js';

export function createDiscordClient() {
  // Initial presence is included with each gateway IDENTIFY, including after a
  // fresh reconnect. A resumed session already has its previous presence.
  return new Client({
    intents: [GatewayIntentBits.Guilds],
    presence: {
      status: 'online',
      activities: [{ name: '/help | https://cerberus-ai-b61.pages.dev/', type: ActivityType.Playing }],
    },
  });
}
