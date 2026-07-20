import { REST, Routes, SlashCommandBuilder } from 'discord.js';

export const commands = [
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Initialise tous les salons du CHU de Faircroft (admin uniquement)')
    .setDefaultMemberPermissions('0'),

  new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Affiche les statistiques du bot (patients, factures, services...)'),
].map(cmd => cmd.toJSON());

export async function deployCommands(token: string, clientId: string, guildId?: string) {
  const rest = new REST().setToken(token);

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
    console.log(`✅ Commandes slash déployées sur le serveur ${guildId}`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body: commands });
    console.log('✅ Commandes slash déployées globalement');
  }
}
