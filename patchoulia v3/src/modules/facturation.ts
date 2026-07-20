import {
  ButtonInteraction, ModalSubmitInteraction, ModalBuilder,
  TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, EmbedBuilder, ForumChannel, Client
} from 'discord.js';
import {
  getPatientById, createFacture, getFactureById, payFacture,
  getFacturesByPatient, getConfig
} from '../database';
import { calcFacture, buildFactureLines, TRANSPORT_CODE_TO_KEY } from '../utils/format';
import { logBot } from '../utils/logs';

export async function openFactureModal(interaction: ButtonInteraction, patientId: string) {
  const patient = await getPatientById(Number(patientId));
  if (!patient) {
    await interaction.reply({ content: '❌ Patient introuvable.', ephemeral: true });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`modal_facture_1:${patientId}`)
    .setTitle(`💰 Facture — ${patient.prenom} ${patient.nom}`);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId('soins_1')
        .setLabel('sali | epi | pheny | metro | nalox')
        .setPlaceholder('Ex : 2/1/0/1/0  →  sali×2, épi×1, metro×1')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId('soins_2')
        .setLabel('morph | band | intub | ches | ncd')
        .setPlaceholder('Ex : 1/3/0/1/0  →  morph×1, band×3, ches×1')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId('os')
        .setLabel('os  — Nombre d\'os cassés (150€ / os)')
        .setPlaceholder('Ex : 2')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId('transport')
        .setLabel('Transport (ambu/helico/vehicule/gend/pomp)')
        .setPlaceholder('ambu')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId('notes')
        .setLabel('Notes / Actes supplémentaires')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
    ),
  );

  await interaction.showModal(modal);
}

function parseQty(str: string, index: number): number {
  const parts = str.split(/[\/\|,;\s]+/).map(s => parseInt(s.trim(), 10) || 0);
  return parts[index] ?? 0;
}

export async function handleFactureSubmit(
  interaction: ModalSubmitInteraction,
  patientId: string,
  client: Client
) {
  await interaction.deferReply({ ephemeral: true });

  const patient = await getPatientById(Number(patientId));
  if (!patient) { await interaction.editReply('❌ Patient introuvable.'); return; }

  const soins1  = interaction.fields.getTextInputValue('soins_1') || '';
  const soins2  = interaction.fields.getTextInputValue('soins_2') || '';
  const osInput = interaction.fields.getTextInputValue('os') || '0';
  const transportRaw = interaction.fields.getTextInputValue('transport').toLowerCase().trim();
  const notes   = interaction.fields.getTextInputValue('notes') || '';

  // soins_1 : sali | epi | pheny | metro | nalox
  const saline  = parseQty(soins1, 0);
  const epi     = parseQty(soins1, 1);
  const pheny   = parseQty(soins1, 2);
  const metro   = parseQty(soins1, 3);
  const nalox   = parseQty(soins1, 4);
  // soins_2 : morph | band | intub | ches | ncd
  const morph      = parseQty(soins2, 0);
  const bandage    = parseQty(soins2, 1);
  const intubation = parseQty(soins2, 2);
  const chest_seal = parseQty(soins2, 3);
  const ncd_kit    = parseQty(soins2, 4);
  const os_casse   = parseInt(osInput, 10) || 0;
  // transport : accepte code court ou clé DB
  const transport = TRANSPORT_CODE_TO_KEY[transportRaw] ?? transportRaw;

  const factureData = { saline, epi, pheny, metro, nalox, morph, bandage, intubation, chest_seal, ncd_kit, os_casse, transport };
  const total = calcFacture(factureData);
  const lines = buildFactureLines(factureData);

  const guild = interaction.guild!;
  const [forumFactId, forumImpId] = await Promise.all([
    getConfig('ch_factures'),
    getConfig('ch_impayees'),
  ]);

  if (!forumFactId || !forumImpId) {
    await interaction.editReply('❌ Salons de facturation non configurés. Lancez /setup.');
    return;
  }

  const forumFact = guild.channels.cache.get(forumFactId) as ForumChannel | undefined;
  const forumImp  = guild.channels.cache.get(forumImpId)  as ForumChannel | undefined;
  if (!forumFact || !forumImp) { await interaction.editReply('❌ Salons forum introuvables.'); return; }

  const date = new Date().toLocaleDateString('fr-FR');

  const embedFacture = new EmbedBuilder()
    .setColor(0xE74C3C)
    .setTitle(`💰 FACTURE — ${date}`)
    .setDescription(`**Patient :** ${patient.prenom} ${patient.nom} — N°${patient.numero_dossier ?? 'N/A'}\n**Date :** ${date}`)
    .addFields(
      { name: '📋 Détail des soins', value: lines, inline: false },
      { name: '💵 TOTAL',  value: `**${total.toFixed(2)}€**`,  inline: true },
      { name: '📊 Statut', value: '❌ **IMPAYÉE**', inline: true },
    );
  if (notes) embedFacture.addFields({ name: '📝 Notes', value: notes, inline: false });
  embedFacture.setFooter({ text: 'CHU de Faircroft • Service Facturation' }).setTimestamp();

  const tempRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_payer_tmp').setLabel('✅ Marquer comme payée').setStyle(ButtonStyle.Success),
  );

  const existingFactures = await getFacturesByPatient(patient.id);
  let threadFactId: string | undefined = existingFactures[0]?.thread_id_facture ?? undefined;
  let threadImpId:  string | undefined = existingFactures[0]?.thread_id_impayee  ?? undefined;
  let msgFactId = '';
  let msgImpId  = '';

  type ForumLike = { threads: { create: (opts: unknown) => Promise<{ id: string }> } };

  if (threadFactId) {
    try {
      const thread = await guild.channels.fetch(threadFactId);
      if (thread?.isThread()) { const m = await thread.send({ embeds: [embedFacture], components: [tempRow] }); msgFactId = m.id; }
      else throw new Error();
    } catch { threadFactId = undefined; }
  }
  if (!threadFactId) {
    const thread = await (forumFact as unknown as ForumLike).threads.create({
      name: `${patient.prenom} ${patient.nom} — Factures`,
      message: { content: `📁 Factures de **${patient.prenom} ${patient.nom}** (N°${patient.numero_dossier ?? 'N/A'})` },
    });
    threadFactId = thread.id;
    const ch = await guild.channels.fetch(thread.id);
    if (ch?.isThread()) { const m = await ch.send({ embeds: [embedFacture], components: [tempRow] }); msgFactId = m.id; }
  }

  if (threadImpId) {
    try {
      const thread = await guild.channels.fetch(threadImpId);
      if (thread?.isThread()) { const m = await thread.send({ embeds: [embedFacture], components: [tempRow] }); msgImpId = m.id; }
      else throw new Error();
    } catch { threadImpId = undefined; }
  }
  if (!threadImpId) {
    const thread = await (forumImp as unknown as ForumLike).threads.create({
      name: `${patient.prenom} ${patient.nom} — Impayées`,
      message: { content: `📁 Factures impayées de **${patient.prenom} ${patient.nom}** (N°${patient.numero_dossier ?? 'N/A'})` },
    });
    threadImpId = thread.id;
    const ch = await guild.channels.fetch(thread.id);
    if (ch?.isThread()) { const m = await ch.send({ embeds: [embedFacture], components: [tempRow] }); msgImpId = m.id; }
  }

  const facture = await createFacture({
    patient_id: patient.id, intervention_id: null,
    saline, epi, pheny, metro, nalox, morph, bandage, intubation, chest_seal, ncd_kit, os_casse,
    transport,
    total, statut: 'impayee',
    thread_id_facture: threadFactId, thread_id_impayee: threadImpId,
    message_id_facture: msgFactId,  message_id_impayee: msgImpId,
  });

  const realRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`btn_payer_facture:${facture.id}`).setLabel('✅ Marquer comme payée').setStyle(ButtonStyle.Success),
  );

  try {
    const t = await guild.channels.fetch(threadFactId!);
    if (t?.isThread() && msgFactId) { const m = await t.messages.fetch(msgFactId); await m.edit({ embeds: [embedFacture], components: [realRow] }); }
  } catch {}
  try {
    const t = await guild.channels.fetch(threadImpId!);
    if (t?.isThread() && msgImpId)  { const m = await t.messages.fetch(msgImpId);  await m.edit({ embeds: [embedFacture], components: [realRow] }); }
  } catch {}

  await interaction.editReply(`✅ **Facture créée** — Total : **${total.toFixed(2)}€** — Statut : ❌ Impayée`);
  await logBot(client, 'Facture créée', `Facture pour **${patient.prenom} ${patient.nom}** — **${total.toFixed(2)}€**`, interaction.user.tag, 0xF1C40F);
}

export async function handlePayerFacture(
  interaction: ButtonInteraction,
  factureId: string,
  client: Client
) {
  await interaction.deferReply({ ephemeral: true });
  const facture = await getFactureById(Number(factureId));
  if (!facture) { await interaction.editReply('❌ Facture introuvable.'); return; }
  if (facture.statut === 'payee') { await interaction.editReply('✅ Cette facture est déjà marquée comme payée.'); return; }

  await payFacture(facture.id);
  const patient = await getPatientById(facture.patient_id);
  const guild = interaction.guild!;

  const embedPayee = new EmbedBuilder()
    .setColor(0x2ECC71)
    .setTitle('✅ FACTURE RÉGLÉE')
    .setDescription(`**Patient :** ${patient?.prenom ?? '?'} ${patient?.nom ?? '?'} — N°${patient?.numero_dossier ?? 'N/A'}`)
    .addFields(
      { name: '💵 Montant réglé',    value: `**${Number(facture.total).toFixed(2)}€**`, inline: true },
      { name: '📊 Statut',           value: '✅ **PAYÉE**',                              inline: true },
      { name: '📅 Date de paiement', value: new Date().toLocaleDateString('fr-FR'),     inline: true },
    )
    .setFooter({ text: `Validé par ${interaction.user.tag}` })
    .setTimestamp();

  try {
    if (facture.thread_id_impayee && facture.message_id_impayee) {
      const thread = await guild.channels.fetch(facture.thread_id_impayee);
      if (thread?.isThread()) { const msg = await thread.messages.fetch(facture.message_id_impayee); await msg.delete(); }
    }
  } catch {}
  try {
    if (facture.thread_id_facture && facture.message_id_facture) {
      const thread = await guild.channels.fetch(facture.thread_id_facture);
      if (thread?.isThread()) { const msg = await thread.messages.fetch(facture.message_id_facture); await msg.edit({ embeds: [embedPayee], components: [] }); }
    }
  } catch {}

  await interaction.editReply(`✅ Facture de **${Number(facture.total).toFixed(2)}€** marquée comme **payée**.`);
  await logBot(client, 'Facture payée', `Facture #${facture.id} de **${Number(facture.total).toFixed(2)}€** réglée.`, interaction.user.tag, 0x2ECC71);
}
