import { Client, EmbedBuilder, TextChannel } from 'discord.js';
import { getConfig } from '../database';

export async function logBot(client: Client, action: string, detail: string, userId?: string, color: number = 0x5865F2) {
  try {
    const channelId = await getConfig('ch_logs');
    if (!channelId) return;
    const channel = client.channels.cache.get(channelId) as TextChannel | undefined;
    if (!channel) return;
    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(`📊 ${action}`)
      .setDescription(detail)
      .setTimestamp();
    if (userId) embed.setFooter({ text: `Par : ${userId}` });
    await channel.send({ embeds: [embed] });
  } catch (_) { /* silent */ }
}
