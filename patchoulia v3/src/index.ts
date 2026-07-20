import { Client, GatewayIntentBits, Partials } from 'discord.js';
import { initDatabase } from './database';
import { onReady } from './events/ready';
import { onInteractionCreate } from './events/interactionCreate';
import { deployCommands } from './commands/index';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;

if (!token || !clientId) {
  console.error('❌ DISCORD_TOKEN et DISCORD_CLIENT_ID sont requis dans les variables d\'environnement.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
  ],
});

client.once('ready', async () => {
  // Initialise la base de données PostgreSQL
  await initDatabase();
  await onReady(client);

  // Déploie les commandes slash sur tous les serveurs
  for (const guild of client.guilds.cache.values()) {
    try {
      await deployCommands(token, clientId, guild.id);
    } catch (err) {
      console.error(`[deploy] Erreur sur le serveur ${guild.id}:`, err);
    }
  }
});

client.on('interactionCreate', async (interaction) => {
  await onInteractionCreate(interaction, client);
});

client.on('guildCreate', async (guild) => {
  try {
    await deployCommands(token, clientId, guild.id);
    console.log(`✅ Commandes déployées sur le nouveau serveur : ${guild.name}`);
  } catch (err) {
    console.error(`[guildCreate] Erreur deploy:`, err);
  }
});

client.on('error', (err) => {
  console.error('[discord] Erreur client :', err);
});

process.on('unhandledRejection', (err) => {
  console.error('[process] Rejet non géré :', err);
});

client.login(token).catch((err) => {
  console.error('❌ Impossible de se connecter à Discord :', err.message);
  process.exit(1);
});
