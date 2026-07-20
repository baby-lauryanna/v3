import { deployCommands } from './commands/index';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.DISCORD_GUILD_ID;

if (!token || !clientId) {
  console.error('❌ DISCORD_TOKEN et DISCORD_CLIENT_ID sont requis.');
  process.exit(1);
}

deployCommands(token, clientId, guildId).catch(console.error);
