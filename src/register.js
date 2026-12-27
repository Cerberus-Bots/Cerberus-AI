import { REST, Routes } from 'discord.js';
import { parseConfig } from './config.js';
import { buildCommands } from './commands.js';

async function register() {
  const config = parseConfig();
  const rest = new REST({ version: '10' }).setToken(config.token);
  const commands = buildCommands(config.limits.inputChars);
  // Explicit registration only; never register global commands automatically.
  for (const guildId of config.allowedGuilds) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, guildId), { body: commands });
  }
  console.info(`[Cerberus AI] Registered ${commands.length} commands in ${config.allowedGuilds.length} guild(s).`);
}
register().catch(() => {
  console.error('[Cerberus AI] Registration failed. Verify bot configuration and guild installation.');
  process.exitCode = 1;
});
