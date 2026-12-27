# Cerberus AI

<img src="logo.png" alt="Cerberus bot logo" width="144">

Cerberus AI is a Discord community assistant in the [Cerberus Bots](https://github.com/Cerberus-Bots) family. This **early development** bot answers explicitly submitted questions through Groq; it is not hosted or connected to a live Discord server by this repository.

## Commands

| Command | Behavior |
| --- | --- |
| `/ask question share_prompt` | With explicit consent, submit only the provided question to Groq, and return a private Discord response. |
| `/help` | Explain commands and privacy before using the bot. |
| `/status` | Report configuration, not a live model availability check. |

The bot does not collect channel messages, DMs, message history, attachments, or user profiles. It does not execute model tool calls, moderation actions, or code. Discord responses are ephemeral and mentions cannot ping anyone. The prompt is still shared with Groq if the caller chooses `share_prompt: True`; review [Groq's data policy](https://console.groq.com/docs/your-data) and your own server policies before enabling AI.

## Self-hosting

1. Install Node.js 24 or later. Clone this repository and run `npm ci`.
2. In the [Discord Developer Portal](https://discord.com/developers/applications), create a **separate** bot application for Cerberus AI.
3. Install it into a designated test server using the bot and applications.commands scopes. **Do not grant Administrator.** No privileged Gateway intents are required.
4. Copy `.env.example` to `.env`, set `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, and your comma-separated `DISCORD_GUILD_IDS`. Never publish the environment file or paste credentials into chat.
5. To activate AI, use your operator-owned [Groq API key](https://console.groq.com/keys) and an exact [supported chat model ID](https://console.groq.com/docs/models), set `GROQ_API_KEY` and `GROQ_MODEL`. Both may instead be left blank; /help and /status still work, and /ask returns a disabled message without a provider request.
6. Run `npm run register` to explicitly register only this app's guild commands. This replaces this app's guild command list with these three commands; use only with the dedicated Cerberus AI app.
7. Run `npm start`.

## Defaults and operational controls

- Maximum 1,200 input characters, 256 model completion tokens, 15-second request deadline.
- Two requests per user per rolling minute, eight total per minute, fifty per rolling day, two simultaneous provider calls globally.
- No automatic retries or hidden tool calls. API failures produce generic messages without echoing provider errors or request data.
- Server allowlist is enforced again during command handling.
- Rate and concurrency limits are **process-local** and reset after restart. Do not scale horizontally without an external shared limiter.
- Provider billing may apply. Limits here bound requests, not currency; configure provider-side budget and billing controls. There is no promise of free or unlimited inference.
- Configure with the bounded parameters documented in `.env.example`.

## Development

```sh
npm ci
npm run check
npm test
```

Tests use fake Discord interactions, clocks and HTTP responses. No Discord login or real AI call occurs during tests or CI. A live deployment, provider account, model availability, and guild command behavior require separate operator verification.

## Related projects

- [Cerberus Music](https://github.com/Cerberus-Bots/Cerberus-Music)
- [Cerberus Tickets](https://github.com/Cerberus-Bots/Cerberus-Tickets)

MIT licensed.
