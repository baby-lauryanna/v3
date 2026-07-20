import {
  ButtonInteraction, ModalSubmitInteraction, ModalBuilder,
  TextInputBuilder, TextInputStyle, ActionRowBuilder, EmbedBuilder,
  ForumChannel, Client
} from 'discord.js';
import { createSanction, getSanctionThreadByAgent, getConfig } from '../database';
import { logBot } from '../utils/logs';

function buildSanctionModal(customId: string, title: string, isMiseAPied: boolean): ModalBuilder {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(title);
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('nom').setLabel('Nom de l\'agent').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('prenom').setLabel('Prénom de l\'agent').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('fonction').setLabel('Fonction / Poste').setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('motif').setLabel('Motif de la sanction').setStyle(TextInputStyle.Paragraph).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('duree').setLabel(isMiseAPied ? 'Durée de la mise à pied' : 'Date d\'effet')
        .setPlaceholder(isMiseAPied ? 'Ex: 3 jours, 1 semaine...' : 'Ex: Immédiat / JJ/MM/AAAA')
        .setStyle(TextInputStyle.Short).setRequired(false)
    ),
  );
  return modal;
}

export async function openAvertissementModal(interaction: ButtonInteraction) {
  await interaction.showModal(buildSanctionModal('modal_sanction_avertissement', '⚠️ Avertissement', false));
}

export async function openMiseAPiedModal(interaction: ButtonInteraction) {
  await interaction.showModal(buildSanctionModal('modal_sanction_mise_a_pied', '🚫 Mise à pied', true));
}

export async function openRenvoiModal(interaction: ButtonInteraction) {
  await interaction.showModal(buildSanctionModal('modal_sanction_renvoi', '❌ Renvoi', false));
}

async function handleSanctionSubmit(
  interaction: ModalSubmitInteraction,
  typeSanction: 'avertissement' | 'mise_a_pied' | 'renvoi',
  client: Client
) {
  await interaction.deferReply({ ephemeral: true });

  const nom = interaction.fields.getTextInputValue('nom');
  const prenom = interaction.fields.getTextInputValue('prenom');
  const fonction = interaction.fields.getTextInputValue('fonction') || 'N/A';
  const motif = interaction.fields.getTextInputValue('motif');
  const duree = interaction.fields.getTextInputValue('duree') || 'N/A';

  const guild = interaction.guild!;
  const forumId = await getConfig('ch_sanction');
  if (!forumId) { await interaction.editReply('❌ Salon décisions de sanction introuvable. Lancez /setup.'); return; }

  const forum = guild.channels.cache.get(forumId) as ForumChannel | undefined;
  if (!forum) { await interaction.editReply('❌ Salon forum introuvable.'); return; }

  const typeLabels = {
    avertissement: { label: '⚠️ AVERTISSEMENT', color: 0xF1C40F as number },
    mise_a_pied:   { label: '🚫 MISE À PIED',   color: 0xE67E22 as number },
    renvoi:        { label: '❌ RENVOI',         color: 0xE74C3C as number },
  };

  const { label, color } = typeLabels[typeSanction];
  const date = new Date().toLocaleDateString('fr-FR');

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`${label} — ${prenom} ${nom}`)
    .addFields(
      { name: '─── DÉCISION DE SANCTION ───', value: '\u200B', inline: false },
      { name: 'Nom', value: nom, inline: true },
      { name: 'Prénom', value: prenom, inline: true },
      { name: 'Fonction', value: fonction, inline: true },
      { name: 'Type de sanction', value: label, inline: true },
      { name: 'Date de décision', value: date, inline: true },
      { name: typeSanction === 'renvoi' ? 'Date d\'effet' : 'Durée', value: duree, inline: true },
      { name: 'Motif', value: motif, inline: false },
      { name: 'Décision émise par', value: interaction.user.tag, inline: false },
    )
    .setFooter({ text: 'CHU de Faircroft • Direction' })
    .setTimestamp();

  const agentKey = `${prenom.toLowerCase()}_${nom.toLowerCase()}`;
  const existingThread = await getSanctionThreadByAgent(agentKey);
  let threadId: string;

  if (existingThread) {
    threadId = existingThread.thread_id;
    try {
      const thread = await guild.channels.fetch(threadId);
      if (thread?.isThread()) {
        await thread.send({ embeds: [embed] });
      } else throw new Error('not thread');
    } catch {
      const thread = await (forum as unknown as { threads: { create: (opts: unknown) => Promise<{ id: string }> } }).threads.create({
        name: `${prenom} ${nom} — Sanctions`,
        message: { embeds: [embed] },
      });
      threadId = thread.id;
    }
  } else {
    const thread = await (forum as unknown as { threads: { create: (opts: unknown) => Promise<{ id: string }> } }).threads.create({
      name: `${prenom} ${nom} — Sanctions`,
      message: { embeds: [embed] },
    });
    threadId = thread.id;
  }

  await createSanction({
    agent_id: agentKey,
    nom, prenom, fonction,
    type_sanction: typeSanction,
    motif, duree,
    sanctionne_par: interaction.user.tag,
    sanctionne_par_id: interaction.user.id,
    thread_id: threadId,
    message_id: null,
  });

  await interaction.editReply(`✅ **${label}** appliqué à **${prenom} ${nom}** — dossier enregistré dans #décisions-de-sanction.`);
  await logBot(client, `Sanction — ${label}`, `**${interaction.user.tag}** a sanctionné **${prenom} ${nom}**.`, interaction.user.tag, color);
}

export async function handleAvertissementSubmit(interaction: ModalSubmitInteraction, client: Client) {
  await handleSanctionSubmit(interaction, 'avertissement', client);
}

export async function handleMiseAPiedSubmit(interaction: ModalSubmitInteraction, client: Client) {
  await handleSanctionSubmit(interaction, 'mise_a_pied', client);
}

export async function handleRenvoiSubmit(interaction: ModalSubmitInteraction, client: Client) {
  await handleSanctionSubmit(interaction, 'renvoi', client);
}
