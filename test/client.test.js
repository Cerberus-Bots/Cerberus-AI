import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActivityType, GatewayIntentBits } from 'discord.js';
import { createDiscordClient } from '../src/client.js';

test('gateway client starts online with the exact branded activity', () => {
  const client = createDiscordClient();
  try {
    assert.equal(client.options.presence.status, 'online');
    assert.deepEqual(client.options.presence.activities, [{
      name: '/help | https://cerberus-ai-b61.pages.dev/',
      type: ActivityType.Playing,
    }]);
    assert.equal(client.options.intents.bitfield, GatewayIntentBits.Guilds);
    assert.equal(client.isReady(), false);
  } finally {
    client.destroy();
  }
});
