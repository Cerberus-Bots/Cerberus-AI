const snowflake = /^[0-9]{17,20}$/;
const modelId = /^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,149}$/;

function getText(env, name) {
  return (env[name] ?? '').trim();
}
function mustSnowflake(value, name) {
  if (!snowflake.test(value)) throw new Error(`Invalid ${name}; expected a Discord ID.`);
  return value;
}
function integer(env, name, fallback, min, max) {
  const raw = env[name];
  if (raw === undefined) return fallback;
  if (!/^[0-9]+$/.test(raw)) throw new Error(`Invalid ${name}; use an integer.`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${name}; use a value from ${min} to ${max}.`);
  }
  return value;
}

export function parseConfig(env = process.env) {
  const token = getText(env, 'DISCORD_TOKEN');
  if (!token) throw new Error('DISCORD_TOKEN is required.');
  const clientId = mustSnowflake(getText(env, 'DISCORD_CLIENT_ID'), 'DISCORD_CLIENT_ID');
  const guilds = getText(env, 'DISCORD_GUILD_IDS').split(',').map(v => v.trim());
  if (!guilds.length || guilds.length > 25 || guilds.some(v => !snowflake.test(v))) {
    throw new Error('DISCORD_GUILD_IDS must contain 1 to 25 Discord IDs.');
  }
  const allowedGuilds = Object.freeze([...new Set(guilds)]);
  const apiKey = getText(env, 'GROQ_API_KEY');
  const model = getText(env, 'GROQ_MODEL');
  if (model && !modelId.test(model)) throw new Error('Invalid GROQ_MODEL.');
  if (apiKey && !model || model && !apiKey) throw new Error('Set both GROQ_API_KEY and GROQ_MODEL, or leave both blank.');
  const limits = Object.freeze({
    inputChars: integer(env, 'AI_MAX_INPUT_CHARS', 1200, 1, 2000),
    outputTokens: integer(env, 'AI_MAX_OUTPUT_TOKENS', 256, 1, 1024),
    timeoutMs: integer(env, 'AI_TIMEOUT_MS', 15000, 1000, 30000),
    userMinute: integer(env, 'AI_USER_REQUESTS_PER_MINUTE', 2, 1, 10),
    globalMinute: integer(env, 'AI_GLOBAL_REQUESTS_PER_MINUTE', 8, 1, 60),
    globalDay: integer(env, 'AI_GLOBAL_REQUESTS_PER_DAY', 50, 1, 1000),
    concurrent: integer(env, 'AI_MAX_CONCURRENT', 2, 1, 8),
  });
  if (limits.userMinute > limits.globalMinute || limits.globalMinute > limits.globalDay) {
    throw new Error('Limits must satisfy user minute <= global minute <= global day.');
  }
  return Object.freeze({
    token, clientId, allowedGuilds,
    provider: Object.freeze({ apiKey, model, enabled: Boolean(apiKey && model) }),
    limits,
  });
}
