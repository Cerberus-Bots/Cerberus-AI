import { Client, Events, GatewayIntentBits } from 'discord.js';
import { parseConfig } from './config.js';
import { makeInteractionHandler } from './bot.js';
import { createGroqProvider } from './provider.js';
import { createLimiter } from './limits.js';

async function main() {
  let config;
  try {
    config = parseConfig();
  } catch (error) {
    // parseConfig emits only fixed errors; no environment values.
    console.error(`[Cerberus AI] ${error.message}`);
    process.exitCode = 1;
    return;
  }
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const log = kind => console.warn(`[Cerberus AI] ${kind}`);
  const handle = makeInteractionHandler({
    config,
    provider: createGroqProvider(config.provider, config.limits),
    limiter: createLimiter(config.limits),
    logger: log,
  });
  client.once(Events.ClientReady, () => console.info('[Cerberus AI] Ready.'));
  client.on(Events.Error, () => log('discord_error'));
  client.on(Events.InteractionCreate, interaction => {
    void handle(interaction).catch(() => log('interaction_error'));
  });

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    client.destroy();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  await client.login(config.token);
}
main().catch(() => {
  console.error('[Cerberus AI] Unable to start Discord client. Check the bot configuration.');
  process.exitCode = 1;
});
