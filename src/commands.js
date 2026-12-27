import { SlashCommandBuilder } from 'discord.js';

export const commandNames = Object.freeze(['ask', 'help', 'status']);

export function buildCommands(inputChars) {
  return [
    new SlashCommandBuilder()
      .setName('ask')
      .setDescription('Ask Cerberus AI a question in a private response.')
      .addStringOption(option => option.setName('question')
        .setDescription('Your question. Never include secrets or private server data.')
        .setRequired(true).setMinLength(1).setMaxLength(inputChars))
      .addBooleanOption(option => option.setName('share_prompt')
        .setDescription('Allow this exact question to be sent to the external Groq AI service.')
        .setRequired(true)),
    new SlashCommandBuilder()
      .setName('help')
      .setDescription('Show Cerberus AI commands and privacy information.'),
    new SlashCommandBuilder()
      .setName('status')
      .setDescription('Check whether the AI is configured without contacting the provider.'),
  ].map(command => command.toJSON());
}
