import {
  ButtonInteraction, ModalSubmitInteraction, ModalBuilder,
  TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, EmbedBuilder, ForumChannel, Client
} from 'discord.js';
import { createVisite, findVisite, createSession, getSession, updateSession, deleteSession, getConfig } from '../database';
import { genId } from '../utils/format';
import { logBot } from '../utils/logs';

function parseSessionData(data: string | Record<string, unknown>): Record<string, unknown> {
  if (typeof data === 'string') return JSON.parse(data);
  return data;
}

export async function openNouvelleVisiteModal(interaction: ButtonInteraction) {
  const sessionId = genId();
  await createSession(sessionId, interaction.user.id, 'visite');

  const modal = new ModalBuilder()
    .setCustomId(`modal_visite_1:${sessionId}`)
    .setTitle('🩺 Visite médicale — Identité (1/2)');

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('prenom').setLabel('Prénom').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('nom').setLabel('Nom').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('date_naissance').setLabel('Date de naissance (JJ/MM/AAAA)').setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('emploi').setLabel('Emploi / Poste').setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('medecin').setLabel('Nom du médecin en charge').setStyle(TextInputStyle.Short).setRequired(false)
    ),
  );
  await interaction.showModal(modal);
}

export async function handleVisiteStep1(interaction: ModalSubmitInteraction, sessionId: string) {
  const session = await getSession(sessionId);
  if (!session) { await interaction.reply({ content: '❌ Session expirée.', ephemeral: true }); return; }

  const data = parseSessionData(session.data);
  data['prenom'] = interaction.fields.getTextInputValue('prenom');
  data['nom'] = interaction.fields.getTextInputValue('nom');
  data['date_naissance'] = interaction.fields.getTextInputValue('date_naissance') || null;
  data['emploi'] = interaction.fields.getTextInputValue('emploi') || null;
  data['medecin'] = interaction.fields.getTextInputValue('medecin') || null;
  await updateSession(sessionId, 2, data);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`btn_visite_2:${sessionId}`).setLabel('➡️ Continuer — Bilan clinique & Conclusion').setStyle(ButtonStyle.Primary),
  );
  await interaction.reply({
    content: `✅ **Étape 1/2 enregistrée** — ${data['prenom']} ${data['nom']}\nCliquez pour continuer.`,
    components: [row], ephemeral: true
  });
}

export async function openVisiteStep2(interaction: ButtonInteraction, sessionId: string) {
  const modal = new ModalBuilder()
    .setCustomId(`modal_visite_2:${sessionId}`)
    .setTitle('🩺 Visite médicale — Bilan clinique (2/2)');

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('tension').setLabel('Tension artérielle').setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('fc_fr_spo2').setLabel('FC (bpm) | FR (resp/min) | SpO2 (%)')
        .setPlaceholder('Ex: 72 | 16 | 98')
        .setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('neuro')
        .setLabel('Examen neurologique')
        .setPlaceholder('Conscience, cognition, nerfs crâniens, force, sensibilité, coordination...')
        .setStyle(TextInputStyle.Paragraph).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('observation').setLabel('Observation').setStyle(TextInputStyle.Paragraph).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('conclusion').setLabel('Conclusion du médecin').setStyle(TextInputStyle.Paragraph).setRequired(false)
    ),
  );
  await interaction.showModal(modal);
}

export async function handleVisiteStep2(interaction: ModalSubmitInteraction, sessionId: string) {
  const session = await getSession(sessionId);
  if (!session) { await interaction.reply({ content: '❌ Session expirée.', ephemeral: true }); return; }

  const data = parseSessionData(session.data);
  const tension = interaction.fields.getTextInputValue('tension') || '';
  const fcFrSpo2 = interaction.fields.getTextInputValue('fc_fr_spo2') || '';
  const parts = fcFrSpo2.split(/[\|,;\s]+/);
  data['bilan_clinique'] = [
    `Tension artérielle : ${tension || 'N/A'}`,
    `Fréquence cardiaque : ${parts[0]?.trim() || 'N/A'} bpm`,
    `Fréquence respiratoire : ${parts[1]?.trim() || 'N/A'} resp/min`,
    `SpO2 : ${parts[2]?.trim() || 'N/A'} %`,
  ].join('\n');
  data['examen_neurologique'] = interaction.fields.getTextInputValue('neuro') || null;
  data['observation'] = interaction.fields.getTextInputValue('observation') || null;
  data['conclusion'] = interaction.fields.getTextInputValue('conclusion') || null;
  await updateSession(sessionId, 3, data);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`btn_visite_valider:${sessionId}`).setLabel('✅ Valider et créer le dossier').setStyle(ButtonStyle.Success),
  );
  await interaction.reply({ content: '✅ **Étape 2/2 enregistrée.** Validez pour créer le dossier.', components: [row], ephemeral: true });
}

export async function handleVisiteValider(
  interaction: ButtonInteraction,
  sessionId: string,
  client: Client
) {
  await interaction.deferReply({ ephemeral: true });

  const session = await getSession(sessionId);
  if (!session) { await interaction.editReply('❌ Session expirée.'); return; }

  const data = parseSessionData(session.data);
  await deleteSession(sessionId);

  const guild = interaction.guild!;
  const forumId = await getConfig('ch_dossier_visite');
  if (!forumId) { await interaction.editReply('❌ Forum visites médicales introuvable. Lancez /setup.'); return; }

  const forum = guild.channels.cache.get(forumId) as ForumChannel | undefined;
  if (!forum) { await interaction.editReply('❌ Salon forum introuvable.'); return; }

  const embed = new EmbedBuilder()
    .setColor(0x2BAB63)
    .setTitle('🩺 DOSSIER DE VISITE MÉDICALE')
    .setDescription('**CHU de Faircroft — Service Médical**')
    .addFields(
      { name: '─── IDENTITÉ DU PATIENT ───', value: '\u200B', inline: false },
      { name: 'Prénom', value: String(data['prenom'] ?? 'N/A'), inline: true },
      { name: 'Nom', value: String(data['nom'] ?? 'N/A'), inline: true },
      { name: 'Date de naissance', value: String(data['date_naissance'] ?? 'N/A'), inline: true },
      { name: 'Emploi', value: String(data['emploi'] ?? 'N/A'), inline: true },
      { name: '─── BILAN CLINIQUE ───', value: '\u200B', inline: false },
      { name: 'Constantes', value: String(data['bilan_clinique'] ?? 'N/A'), inline: false },
      { name: '─── EXAMEN NEUROLOGIQUE ───', value: '\u200B', inline: false },
      { name: 'Examen', value: String(data['examen_neurologique'] ?? 'N/A'), inline: false },
      { name: '─── OBSERVATION & CONCLUSION ───', value: '\u200B', inline: false },
      { name: 'Observation', value: String(data['observation'] ?? 'N/A'), inline: false },
      { name: 'Conclusion', value: String(data['conclusion'] ?? 'N/A'), inline: false },
      { name: '─── MÉDECIN ───', value: '\u200B', inline: false },
      { name: 'Nom du médecin', value: String(data['medecin'] ?? 'N/A'), inline: false },
    )
    .setFooter({ text: `CHU de Faircroft • Visite du ${new Date().toLocaleDateString('fr-FR')}` })
    .setTimestamp();

  const thread = await (forum as unknown as { threads: { create: (opts: unknown) => Promise<{ id: string }> } }).threads.create({
    name: `${data['prenom']} ${data['nom']} — ${new Date().toLocaleDateString('fr-FR')}`,
    message: { embeds: [embed] },
  });

  await createVisite({
    nom: String(data['nom']),
    prenom: String(data['prenom']),
    date_naissance: data['date_naissance'] as string | null,
    emploi: data['emploi'] as string | null,
    bilan_clinique: data['bilan_clinique'] as string | null,
    examen_neurologique: data['examen_neurologique'] as string | null,
    observation: data['observation'] as string | null,
    conclusion: data['conclusion'] as string | null,
    medecin: data['medecin'] as string | null,
    thread_id: thread.id,
    message_id: null,
  });

  await interaction.editReply(`✅ **Dossier de visite médicale créé** pour **${data['prenom']} ${data['nom']}** dans #dossier-visite-médicale.`);
  await logBot(client, 'Visite médicale', `Dossier créé pour **${data['prenom']} ${data['nom']}**.`, interaction.user.tag, 0x2BAB63);
}

export async function openRechercheVisite(interaction: ButtonInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('modal_recherche_visite')
    .setTitle('🔍 Rechercher une visite médicale');

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('query')
        .setLabel('Nom ou Prénom du patient')
        .setStyle(TextInputStyle.Short).setRequired(true)
    )
  );
  await interaction.showModal(modal);
}

export async function handleRechercheVisite(interaction: ModalSubmitInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const q = interaction.fields.getTextInputValue('query');
  const results = await findVisite(q);

  if (!results.length) {
    await interaction.editReply(`❌ Aucune visite trouvée pour **"${q}"**.`);
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x2BAB63)
    .setTitle(`🔍 Visites médicales pour "${q}"`)
    .setDescription(results.slice(0, 10).map((v, i) =>
      `**${i + 1}.** ${v.prenom} ${v.nom} — ${v.date_naissance ?? 'N/A'}${v.thread_id ? ` — <#${v.thread_id}>` : ''}`
    ).join('\n'));

  await interaction.editReply({ embeds: [embed] });
}
