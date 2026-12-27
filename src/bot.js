import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from 'discord.js';
import { ProviderError } from './provider.js';

const MENTIONS = Object.freeze({ parse: [], repliedUser: false });
const MAX_DISCORD_REPLY_CHARS = 1800;
// Mint, teal and cool indigo from the Cerberus AI profile mark.
const COLORS = Object.freeze({ mint: 0x85f8ce, teal: 0x36e7ce, indigo: 0x849ef4 });
const WEBSITE = 'https://cerberus-ai-b61.pages.dev/';
const HELP = [
  '/ask question share_prompt:True — sends only the question to Groq for a private reply.',
  '/status — checks configuration without contacting Groq.',
  '/help — shows this notice.',
  'Do not submit passwords, tokens, confidential messages, or private server data. ' +
    'Only you can see the Discord reply, but the question is sent to the external AI provider.',
  'The bot does not read chat history or execute commands. Answers can be wrong.',
].join('\n');
const PUBLIC_REASONS = {
  busy_user: 'Your previous request is still running.',
  busy_global: 'Cerberus AI is busy. Try again shortly.',
  daily: 'The bot reached its rolling daily request cap. Try again later.',
  global_minute: 'The bot reached its request limit. Try again shortly.',
  user_minute: 'You reached your per-minute request limit. Try again shortly.',
};
function themedEmbed(title, description, color, footer) {
  return new EmbedBuilder().setTitle(title).setDescription(description).setColor(color).setFooter({ text: footer });
}
function notice(content) {
  return themedEmbed('Cerberus AI | Notice', content, COLORS.indigo, 'Cerberus AI • Private response');
}
function reply(interaction, content) {
  return interaction.reply({ embeds: [notice(content)], flags: MessageFlags.Ephemeral, allowedMentions: MENTIONS });
}
function editReply(interaction, embed) {
  return interaction.editReply({ embeds: [embed], allowedMentions: MENTIONS });
}

export function makeInteractionHandler({ config, provider, limiter, logger = () => {} }) {
  const guilds = new Set(config.allowedGuilds);
  return async function handleInteraction(interaction) {
    if (!interaction.isChatInputCommand()) return;

    let deferred = false;
    let reservation;
    try {
      if (!interaction.guildId || !guilds.has(interaction.guildId)) {
        await reply(interaction, 'This bot is not enabled here.');
        return;
      }

      switch (interaction.commandName) {
        case 'help':
          await interaction.reply({
            embeds: [themedEmbed('Cerberus AI', HELP, COLORS.mint, 'Opt-in AI • Private replies').setURL(WEBSITE)],
            components: [new ActionRowBuilder().addComponents(
              new ButtonBuilder().setLabel('Cerberus AI website').setStyle(ButtonStyle.Link).setURL(WEBSITE)
            )],
            flags: MessageFlags.Ephemeral,
            allowedMentions: MENTIONS,
          });
          return;
        case 'status':
          await interaction.reply({
            embeds: [themedEmbed('Cerberus AI | Status', provider.enabled
              ? 'Cerberus AI is configured. No live provider check was performed.'
              : 'Cerberus AI is disabled until its operator configures the provider.',
            provider.enabled ? COLORS.mint : COLORS.indigo, 'Configuration only • Private response')],
            flags: MessageFlags.Ephemeral,
            allowedMentions: MENTIONS,
          });
          return;
        case 'ask':
          break;
        default:
          await reply(interaction, 'Unknown command. Use /help.');
          return;
      }

      const prompt = interaction.options.getString('question', true).trim();
      const consent = interaction.options.getBoolean('share_prompt', true);
      if (consent !== true) {
        await reply(interaction, 'No request was sent. Set share_prompt to True only if you agree to share this question with Groq.');
        return;
      }
      if (!provider.enabled) {
        await reply(interaction, 'Cerberus AI is not configured. No request was sent.');
        return;
      }
      if (!prompt || prompt.length > config.limits.inputChars) {
        await reply(interaction, 'Please enter a valid question within the length limit.');
        return;
      }
      const userId = interaction.user?.id;
      if (typeof userId !== 'string' || !userId) {
        await reply(interaction, 'Unable to validate the request.');
        return;
      }
      reservation = limiter.reserve(userId);
      if (!reservation.ok) {
        await reply(interaction, PUBLIC_REASONS[reservation.reason] ?? 'Try again later.');
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      deferred = true;
      const answer = await provider.answer(prompt);
      const suffix = '\n… (answer trimmed)';
      let content = answer;
      if (answer.length > MAX_DISCORD_REPLY_CHARS) {
        let prefix = answer.slice(0, MAX_DISCORD_REPLY_CHARS - suffix.length);
        if (/[\uD800-\uDBFF]$/.test(prefix)) prefix = prefix.slice(0, -1);
        content = prefix + suffix;
      }
      await editReply(interaction, themedEmbed('Cerberus AI | Answer', content, COLORS.teal, 'AI-generated • Private reply • Verify important details'));
    } catch (error) {
      // Never print exception messages, request contents, provider bodies, or IDs.
      const reason = error instanceof ProviderError ? error.kind : 'interaction_error';
      logger(reason);
      const content = reason === 'timeout'
        ? 'The AI provider took too long. Please try again later.'
        : reason === 'rate_limited'
          ? 'The provider is temporarily rate-limited. Please try again later.'
          : 'Cerberus AI could not complete that request. Please try again later.';
      try {
        if (deferred || interaction.deferred || interaction.replied) {
          await editReply(interaction, notice(content));
        } else {
          await reply(interaction, content);
        }
      } catch { logger('reply_failed'); }
    } finally {
      if (reservation?.ok) reservation.release();
    }
  };
}
