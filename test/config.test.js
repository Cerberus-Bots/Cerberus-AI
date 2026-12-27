import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../src/config.js';
import { buildCommands } from '../src/commands.js';

const env = {
  DISCORD_TOKEN: 'discord-fixture-not-real',
  DISCORD_CLIENT_ID: '123456789012345678',
  DISCORD_GUILD_IDS: '987654321098765432,987654321098765432',
};

test('safe defaults and guild deduplication', () => {
  const cfg = parseConfig(env);
  assert.equal(cfg.provider.enabled, false);
  assert.deepEqual(cfg.allowedGuilds, ['987654321098765432']);
  assert.equal(cfg.limits.globalDay, 50);
  assert.equal(cfg.limits.outputTokens, 256);
  assert.equal(cfg.limits.inputChars, 1200);
});

test('operator must supply both provider settings', () => {
  assert.throws(() => parseConfig({...env, GROQ_API_KEY:'fixture'}), /Set both/);
  assert.throws(() => parseConfig({...env, GROQ_MODEL:'fixture-model'}), /Set both/);
  assert.equal(parseConfig({...env,GROQ_API_KEY:'fixture',GROQ_MODEL:'provider/model'}).provider.enabled,true);
  assert.throws(() => parseConfig({...env,GROQ_API_KEY:'fixture',GROQ_MODEL:'invalid model'}), /Invalid GROQ_MODEL/);
});

test('startup fails closed for missing IDs and malformed limits', () => {
  for (const [patch, pattern] of [
    [{DISCORD_TOKEN:''},/DISCORD_TOKEN/],
    [{DISCORD_CLIENT_ID:'abcd'},/DISCORD_CLIENT_ID/],
    [{DISCORD_GUILD_IDS:''},/DISCORD_GUILD_IDS/],
    [{DISCORD_GUILD_IDS:'987654321098765432,'},/DISCORD_GUILD_IDS/],
    [{AI_TIMEOUT_MS:'0'},/AI_TIMEOUT_MS/],
    [{AI_TIMEOUT_MS:'Infinity'},/AI_TIMEOUT_MS/],
    [{AI_TIMEOUT_MS:''},/AI_TIMEOUT_MS/],
    [{AI_TIMEOUT_MS:'1e4'},/AI_TIMEOUT_MS/],
    [{AI_MAX_OUTPUT_TOKENS:'999999999999'},/AI_MAX_OUTPUT_TOKENS/],
    [{AI_MAX_INPUT_CHARS:'2001'},/AI_MAX_INPUT_CHARS/],
    [{AI_USER_REQUESTS_PER_MINUTE:'10',AI_GLOBAL_REQUESTS_PER_MINUTE:'2'},/Limits must/],
    [{AI_GLOBAL_REQUESTS_PER_DAY:'1'},/Limits must/],
  ]) assert.throws(() => parseConfig({...env,...patch}),pattern);
});

test('command payload registers only three commands and makes consent required', () => {
  const cmds = buildCommands(100);
  assert.deepEqual(cmds.map(c=>c.name), ['ask','help','status']);
  assert.deepEqual(cmds[0].options.map(o => [o.name,o.required]), [
    ['question',true],['share_prompt',true],
  ]);
  assert.equal(cmds[0].options[0].max_length,100);
});
