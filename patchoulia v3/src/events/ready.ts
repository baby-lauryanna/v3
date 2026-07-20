import { Client } from 'discord.js';

export async function onReady(client: Client) {
  console.log(`✅ Bot connecté en tant que ${client.user?.tag}`);
  client.user?.setPresence({
    activities: [{ name: '🏥 CHU de Faircroft | Secrétariat' }],
    status: 'online',
  });
}
