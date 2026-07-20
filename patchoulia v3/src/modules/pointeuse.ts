import {
  ButtonInteraction, EmbedBuilder, TextChannel, Client
} from 'discord.js';
import {
  getActiveShift, startShift, endShift, startPause, endPause,
  getAllActiveShifts, getShiftHistory, getConfig
} from '../database';
import { secondsToHMS, formatDate } from '../utils/format';
import { logBot } from '../utils/logs';

export async function handlePriseService(interaction: ButtonInteraction, client: Client) {
  const existing = await getActiveShift(interaction.user.id);
  if (existing) {
    await interaction.reply({
      content: `⚠️ Vous êtes déjà **en service** depuis ${formatDate(existing.prise_service!)}.\nTerminez votre service actuel avant d'en commencer un nouveau.`,
      ephemeral: true
    });
    return;
  }

  await startShift(interaction.user.id, interaction.user.tag);
  const now = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });

  await interaction.reply({
    content: `✅ **Prise de service enregistrée** — ${now}\nBonne prise de service, **${interaction.user.displayName}** !`,
    ephemeral: true
  });

  await updatePointeusePanel(interaction, client);
  await logBot(client, 'Pointeuse — Prise de service', `**${interaction.user.tag}** a pris son service à ${now}.`, interaction.user.tag, 0x2ECC71);
}

export async function handleFinService(interaction: ButtonInteraction, client: Client) {
  const shift = await getActiveShift(interaction.user.id);
  if (!shift) {
    await interaction.reply({ content: '❌ Vous n\'avez pas de service actif.', ephemeral: true });
    return;
  }

  const finished = await endShift(shift.id);
  const serviceSec = finished.total_service_sec;
  const pauseSec = finished.total_pause_sec;

  const embed = new EmbedBuilder()
    .setColor(0xE74C3C)
    .setTitle('🔴 Fin de service')
    .addFields(
      { name: '👤 Agent', value: interaction.user.tag, inline: true },
      { name: '🟢 Prise de service', value: formatDate(finished.prise_service!), inline: true },
      { name: '🔴 Fin de service', value: formatDate(finished.fin_service!), inline: true },
      { name: '⏱️ Temps de service', value: secondsToHMS(serviceSec), inline: true },
      { name: '☕ Temps de pause', value: secondsToHMS(pauseSec), inline: true },
      { name: '✅ Temps effectif', value: secondsToHMS(Math.max(0, serviceSec - pauseSec)), inline: true },
    )
    .setTimestamp();

  await interaction.reply({ embeds: [embed], ephemeral: true });
  await updatePointeusePanel(interaction, client);
  await logBot(client, 'Pointeuse — Fin de service', `**${interaction.user.tag}** a terminé son service. Durée : ${secondsToHMS(serviceSec)}.`, interaction.user.tag, 0xE74C3C);
}

export async function handlePrisePause(interaction: ButtonInteraction, client: Client) {
  const shift = await getActiveShift(interaction.user.id);
  if (!shift) {
    await interaction.reply({ content: '❌ Vous n\'avez pas de service actif.', ephemeral: true });
    return;
  }
  if (shift.statut === 'en_pause') {
    await interaction.reply({ content: '☕ Vous êtes déjà **en pause**.', ephemeral: true });
    return;
  }

  await startPause(shift.id);
  const now = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });

  await interaction.reply({ content: `☕ **Début de pause enregistré** — ${now}\nBonne pause !`, ephemeral: true });
  await updatePointeusePanel(interaction, client);
  await logBot(client, 'Pointeuse — Pause', `**${interaction.user.tag}** a commencé sa pause à ${now}.`, undefined, 0xF39C12);
}

export async function handleFinPause(interaction: ButtonInteraction, client: Client) {
  const shift = await getActiveShift(interaction.user.id);
  if (!shift || shift.statut !== 'en_pause') {
    await interaction.reply({ content: '❌ Vous n\'êtes pas en pause.', ephemeral: true });
    return;
  }

  await endPause(shift.id);
  const now = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });

  await interaction.reply({ content: `🔙 **Retour de pause enregistré** — ${now}`, ephemeral: true });
  await updatePointeusePanel(interaction, client);
  await logBot(client, 'Pointeuse — Retour', `**${interaction.user.tag}** a repris son service à ${now}.`, undefined, 0x9B59B6);
}

export async function handleResumeService(interaction: ButtonInteraction) {
  const history = await getShiftHistory(interaction.user.id, 5);
  if (!history.length) {
    await interaction.reply({ content: '❌ Aucun historique de service trouvé.', ephemeral: true });
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x9B59B6)
    .setTitle(`📊 Résumé de service — ${interaction.user.displayName}`)
    .setDescription('Vos 5 derniers services :');

  for (const shift of history) {
    const serviceSec = shift.total_service_sec;
    const pauseSec = shift.total_pause_sec;
    const status = shift.fin_service ? '🔴 Terminé' : shift.statut === 'en_pause' ? '☕ En pause' : '🟢 En cours';
    embed.addFields({
      name: `${status} — ${formatDate(shift.prise_service ?? shift.created_at)}`,
      value: `Service : ${secondsToHMS(serviceSec)} | Pause : ${secondsToHMS(pauseSec)} | Effectif : ${secondsToHMS(Math.max(0, serviceSec - pauseSec))}`,
      inline: false
    });
  }

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function updatePointeusePanel(interaction: ButtonInteraction, client: Client) {
  try {
    const chId = await getConfig('ch_pointeuse');
    if (!chId) return;
    const channel = interaction.guild?.channels.cache.get(chId) as TextChannel | undefined;
    if (!channel) return;

    const actifs = await getAllActiveShifts();
    const enService = actifs.filter(s => s.statut === 'en_service');
    const enPause = actifs.filter(s => s.statut === 'en_pause');

    const messages = await channel.messages.fetch({ limit: 20 });
    const statusMsg = messages.find(m => m.author.id === client.user?.id && m.embeds?.[0]?.title?.includes('Personnel en service'));

    const statusEmbed = new EmbedBuilder()
      .setColor(0x9B59B6)
      .setTitle('👥 Personnel en service — Temps réel')
      .setTimestamp();

    statusEmbed.addFields(
      {
        name: `🟢 En service (${enService.length})`,
        value: enService.length > 0
          ? enService.map(s => `• **${s.user_name}** — depuis ${formatDate(s.prise_service!)}`).join('\n')
          : '_Personne en service_',
        inline: false
      },
      {
        name: `☕ En pause (${enPause.length})`,
        value: enPause.length > 0
          ? enPause.map(s => `• **${s.user_name}** — pause depuis ${formatDate(s.prise_pause!)}`).join('\n')
          : '_Personne en pause_',
        inline: false
      }
    );

    if (statusMsg) {
      await statusMsg.edit({ embeds: [statusEmbed] });
    } else {
      await channel.send({ embeds: [statusEmbed] });
    }
  } catch {}
}
