import {
  ButtonInteraction, ModalSubmitInteraction, ModalBuilder,
  TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, EmbedBuilder, ForumChannel, Client, Guild,
} from 'discord.js';
import {
  createPatient, findPatient, getPatientById, updatePatient,
  createIntervention, getInterventionById, updateIntervention,
  getConfig, Patient, Intervention,
} from '../database';
import { logBot } from '../utils/logs';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const v  = (s: string) => s.trim() || null;
const d  = (s?: string | null) => s?.trim() || '—';
const sv = (s?: string | null) => s ?? '';          // setValue helper

// ─── Embed & Boutons du dossier ───────────────────────────────────────────────
function buildPatientHeader(patient: Patient): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x1F8B4C)
    .setTitle('🏥 CHU DE FAIRCROFT — DOSSIER D\'ADMISSION')
    .addFields(
      { name: 'Nom',               value: patient.nom,                     inline: true },
      { name: 'Prénom',            value: patient.prenom,                  inline: true },
      { name: 'N° Dossier',        value: patient.numero_dossier ?? 'N/A', inline: true },
      { name: 'Date de naissance', value: patient.date_naissance ?? 'N/A', inline: true },
      { name: 'Sexe',              value: patient.sexe ?? 'N/A',           inline: true },
    )
    .setFooter({ text: `CHU de Faircroft • Créé le ${new Date().toLocaleDateString('fr-FR')}` });
}

function buildDossierEmbed(patient: Patient, intv: Intervention): EmbedBuilder {
  const autres = [
    intv.temperature && `Temp:${intv.temperature}`,
    intv.glycemie    && `Glyc:${intv.glycemie}`,
    intv.gcs         && `GCS:${intv.gcs}`,
    intv.eva         && `EVA:${intv.eva}`,
  ].filter(Boolean).join(' | ') || '—';

  return new EmbedBuilder()
    .setColor(0x2B82CB)
    .setTitle(`📋 DOSSIER EN COURS — ${patient.prenom} ${patient.nom}`)
    .setDescription(`**N° ${d(patient.numero_dossier)}** • ${d(patient.sexe)} • ${d(patient.date_naissance)}`)
    .addFields(
      {
        name: '🚑 ADMISSION',
        value: `**Date/Heure :** ${d(intv.date_admission)} ${d(intv.heure_admission)}\n**Mode :** ${d(intv.mode_arrivee)}\n**Motif :** ${d(intv.motif)}`,
        inline: false,
      },
      {
        name: '❤️ CONSTANTES VITALES',
        value: `FC : **${d(intv.fc)}** bpm  •  FR : **${d(intv.fr)}** /min  •  SpO2 : **${d(intv.spo2)}** %\nTA : **${d(intv.tension)}**  •  ${autres}`,
        inline: false,
      },
      { name: '🔍 CIRCONSTANCES',        value: d(intv.circonstances),        inline: false },
      { name: '🩸 Antécédents',          value: d(intv.antecedents),          inline: true  },
      { name: '⚠️ Allergies',            value: d(intv.allergies),            inline: true  },
      { name: '💊 Traitements habituels', value: d(intv.traitements_habituels), inline: false },
      { name: '🩻 Examens prescrits',    value: d(intv.examens_prescrits),    inline: true  },
      { name: '💉 Traitements réalisés', value: d(intv.traitements_realises), inline: true  },
      {
        name: '🏥 DÉCISION MÉDICALE',
        value: `**État :** ${d(intv.etat_general)}\n**Décision :** ${d(intv.decision_medicale)}`,
        inline: false,
      },
      {
        name: '👨‍⚕️ Équipe soignante',
        value: `Médecin : ${d(intv.medecin)}\nInfirmier(ère) : ${d(intv.infirmier)}`,
        inline: false,
      },
      { name: '📝 Observations', value: d(intv.observations), inline: false },
    )
    .setFooter({ text: `CHU de Faircroft • Intervention #${intv.id}` })
    .setTimestamp();
}

function buildDossierButtons(patientId: number, interventionId: number): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`btn_fill_admission:${patientId}:${interventionId}`).setLabel('📋 Admission').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`btn_fill_constantes:${patientId}:${interventionId}`).setLabel('❤️ Constantes').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`btn_fill_circonstances:${patientId}:${interventionId}`).setLabel('🔍 Circonstances').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`btn_fill_decision:${patientId}:${interventionId}`).setLabel('🔬 Examens & Décision').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`btn_creer_facture:${patientId}`).setLabel('💰 Facturation').setStyle(ButtonStyle.Success),
    ),
  ];
}

async function refreshDossierEmbed(guild: Guild, interventionId: number, patientId: number) {
  const [patient, intervention] = await Promise.all([
    getPatientById(patientId),
    getInterventionById(interventionId),
  ]);
  if (!patient || !intervention || !patient.thread_id || !intervention.message_id) return;

  const thread = await guild.channels.fetch(patient.thread_id).catch(() => null);
  if (!thread?.isThread()) return;

  const msg = await thread.messages.fetch(intervention.message_id).catch(() => null);
  if (!msg) return;

  await msg.edit({
    embeds: [buildDossierEmbed(patient, intervention)],
    components: buildDossierButtons(patient.id, intervention.id),
  });
}

// ─── Nouveau patient — Identité ───────────────────────────────────────────────
export async function openNouveauPatientModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('modal_patient_1')
    .setTitle('📋 Nouveau patient — Identité');

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('nom').setLabel('Nom').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('prenom').setLabel('Prénom').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('date_naissance').setLabel('Date de naissance (JJ/MM/AAAA)').setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('sexe').setLabel('Sexe (Homme / Femme)').setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('numero_dossier').setLabel('N° dossier (vide = auto)').setStyle(TextInputStyle.Short).setRequired(false)
    ),
  );

  await interaction.showModal(modal);
}

export async function handlePatientStep1(interaction: ModalSubmitInteraction, client: Client) {
  await interaction.deferReply({ ephemeral: true });

  const nom            = interaction.fields.getTextInputValue('nom').trim();
  const prenom         = interaction.fields.getTextInputValue('prenom').trim();
  const date_naissance = v(interaction.fields.getTextInputValue('date_naissance'));
  const sexe           = v(interaction.fields.getTextInputValue('sexe'));
  const numero_dossier = v(interaction.fields.getTextInputValue('numero_dossier')) || `DHF-${Date.now()}`;

  const guild   = interaction.guild!;
  const forumId = await getConfig('ch_dossier_patient');
  if (!forumId) { await interaction.editReply('❌ Forum introuvable. Lancez /setup.'); return; }
  const forum = await guild.channels.fetch(forumId).catch(() => null) as ForumChannel | null;
  if (!forum)  { await interaction.editReply('❌ Salon forum introuvable.'); return; }

  // Créer patient + intervention vide
  const patient      = await createPatient({ nom, prenom, date_naissance, age: null, sexe, numero_dossier, telephone: null, adresse: null });
  const intervention = await createIntervention({ patient_id: patient.id });

  // Post forum : message d'en-tête (sticky)
  const thread = await forum.threads.create({
    name: `${prenom} ${nom} — ${numero_dossier}`,
    message: { embeds: [buildPatientHeader(patient)] },
    appliedTags: [],
  });
  await updatePatient(patient.id, { thread_id: thread.id });

  // Message de travail éditable avec tous les boutons
  const msg = await thread.send({
    embeds: [buildDossierEmbed(patient, intervention)],
    components: buildDossierButtons(patient.id, intervention.id),
  });
  await updateIntervention(intervention.id, { message_id: msg.id });

  await interaction.editReply(`✅ Dossier créé pour **${prenom} ${nom}** (${numero_dossier}) → <#${thread.id}>`);
  await logBot(client, 'Dossier Patient', `Dossier de **${prenom} ${nom}** (${numero_dossier}) créé.`, interaction.user.tag);
}

// ─── Bouton : Admission ───────────────────────────────────────────────────────
export async function openFillAdmission(interaction: ButtonInteraction, patientId: string, interventionId: string) {
  const [patient, intv] = await Promise.all([
    getPatientById(Number(patientId)),
    getInterventionById(Number(interventionId)),
  ]);
  const dateHeure = intv?.date_admission
    ? `${intv.date_admission}${intv.heure_admission ? ' ' + intv.heure_admission : ''}`
    : '';

  const modal = new ModalBuilder()
    .setCustomId(`modal_fill_admission:${patientId}:${interventionId}`)
    .setTitle('🚑 Admission');
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('telephone').setLabel('Téléphone').setStyle(TextInputStyle.Short).setRequired(false).setValue(sv(patient?.telephone))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('adresse').setLabel('Adresse').setStyle(TextInputStyle.Short).setRequired(false).setValue(sv(patient?.adresse))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('date_heure').setLabel('Admission (JJ/MM/AAAA HH:MM)').setStyle(TextInputStyle.Short).setRequired(false).setValue(dateHeure)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('mode_arrivee').setLabel('Mode d\'arrivée (Ambulance/SMUR/Hélico)').setStyle(TextInputStyle.Short).setRequired(false).setValue(sv(intv?.mode_arrivee))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('motif').setLabel('Motif de consultation').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(sv(intv?.motif))
    ),
  );
  await interaction.showModal(modal);
}

export async function handleFillAdmission(interaction: ModalSubmitInteraction, patientId: string, interventionId: string) {
  await interaction.deferReply({ ephemeral: true });

  const telephone   = v(interaction.fields.getTextInputValue('telephone'));
  const adresse     = v(interaction.fields.getTextInputValue('adresse'));
  const dateHeure   = interaction.fields.getTextInputValue('date_heure').trim();
  const [datePart, heurePart] = dateHeure.split(' ');
  const mode_arrivee = v(interaction.fields.getTextInputValue('mode_arrivee'));
  const motif        = v(interaction.fields.getTextInputValue('motif'));

  const patId  = Number(patientId);
  const intvId = Number(interventionId);

  await Promise.all([
    updatePatient(patId, { telephone: telephone ?? undefined, adresse: adresse ?? undefined }),
    updateIntervention(intvId, {
      date_admission: datePart || null,
      heure_admission: heurePart || null,
      mode_arrivee,
      motif,
    }),
  ]);

  await refreshDossierEmbed(interaction.guild!, intvId, patId);
  await interaction.editReply('✅ Admission enregistrée.');
}

// ─── Bouton : Constantes vitales ──────────────────────────────────────────────
export async function openFillConstantes(interaction: ButtonInteraction, patientId: string, interventionId: string) {
  const intv = await getInterventionById(Number(interventionId));
  const autresSv = [intv?.temperature, intv?.glycemie, intv?.gcs, intv?.eva]
    .map(x => x ?? '').join(' | ').replace(/( \| )+$/, '');

  const modal = new ModalBuilder()
    .setCustomId(`modal_fill_constantes:${patientId}:${interventionId}`)
    .setTitle('❤️ Constantes vitales');
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('fc').setLabel('FC — Fréquence cardiaque (bpm)').setStyle(TextInputStyle.Short).setRequired(false)
        .setPlaceholder('Ex : 72').setValue(sv(intv?.fc))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('fr').setLabel('FR — Fréquence respiratoire (/min)').setStyle(TextInputStyle.Short).setRequired(false)
        .setPlaceholder('Ex : 16').setValue(sv(intv?.fr))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('spo2').setLabel('SpO2 (%)').setStyle(TextInputStyle.Short).setRequired(false)
        .setPlaceholder('Ex : 98').setValue(sv(intv?.spo2))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('tension').setLabel('Tension artérielle').setStyle(TextInputStyle.Short).setRequired(false)
        .setPlaceholder('Ex : 120/80').setValue(sv(intv?.tension))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('autres').setLabel('Temp | Glycémie | GCS | EVA').setStyle(TextInputStyle.Short).setRequired(false)
        .setPlaceholder('Ex : 37.2 | 5.2 | 15 | 3').setValue(autresSv)
    ),
  );
  await interaction.showModal(modal);
}

export async function handleFillConstantes(interaction: ModalSubmitInteraction, patientId: string, interventionId: string) {
  await interaction.deferReply({ ephemeral: true });

  const fc      = v(interaction.fields.getTextInputValue('fc'));
  const fr      = v(interaction.fields.getTextInputValue('fr'));
  const spo2    = v(interaction.fields.getTextInputValue('spo2'));
  const tension = v(interaction.fields.getTextInputValue('tension'));
  const autres  = interaction.fields.getTextInputValue('autres').split('|').map(s => s.trim());

  const intvId = Number(interventionId);
  await updateIntervention(intvId, {
    fc, fr, spo2, tension,
    temperature: autres[0] || null,
    glycemie:    autres[1] || null,
    gcs:         autres[2] || null,
    eva:         autres[3] || null,
  });

  await refreshDossierEmbed(interaction.guild!, intvId, Number(patientId));
  await interaction.editReply('✅ Constantes enregistrées.');
}

// ─── Bouton : Circonstances & Antécédents ─────────────────────────────────────
export async function openFillCirconstances(interaction: ButtonInteraction, patientId: string, interventionId: string) {
  const intv = await getInterventionById(Number(interventionId));

  const modal = new ModalBuilder()
    .setCustomId(`modal_fill_circonstances:${patientId}:${interventionId}`)
    .setTitle('🔍 Circonstances & Antécédents');
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('circonstances').setLabel('Circonstances (AVP/Chute/Agression...)').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setValue(sv(intv?.circonstances))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('antecedents').setLabel('Antécédents médicaux').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setValue(sv(intv?.antecedents))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('allergies').setLabel('Allergies connues').setStyle(TextInputStyle.Short).setRequired(false)
        .setValue(sv(intv?.allergies))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('traitements_habituels').setLabel('Traitements habituels').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setValue(sv(intv?.traitements_habituels))
    ),
  );
  await interaction.showModal(modal);
}

export async function handleFillCirconstances(interaction: ModalSubmitInteraction, patientId: string, interventionId: string) {
  await interaction.deferReply({ ephemeral: true });

  const intvId = Number(interventionId);
  await updateIntervention(intvId, {
    circonstances:       v(interaction.fields.getTextInputValue('circonstances')),
    antecedents:         v(interaction.fields.getTextInputValue('antecedents')),
    allergies:           v(interaction.fields.getTextInputValue('allergies')),
    traitements_habituels: v(interaction.fields.getTextInputValue('traitements_habituels')),
  });

  await refreshDossierEmbed(interaction.guild!, intvId, Number(patientId));
  await interaction.editReply('✅ Circonstances & antécédents enregistrés.');
}

// ─── Bouton : Examens & Décision médicale ─────────────────────────────────────
export async function openFillDecision(interaction: ButtonInteraction, patientId: string, interventionId: string) {
  const intv = await getInterventionById(Number(interventionId));
  const etatDecision = [intv?.etat_general, intv?.decision_medicale].filter(Boolean).join(' | ');
  const equipe       = [intv?.medecin, intv?.infirmier].filter(Boolean).join(' | ');

  const modal = new ModalBuilder()
    .setCustomId(`modal_fill_decision:${patientId}:${interventionId}`)
    .setTitle('🔬 Examens & Décision médicale');
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('examens').setLabel('Examens prescrits (Radio/Scanner/ECG...)').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setValue(sv(intv?.examens_prescrits))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('traitements').setLabel('Traitements réalisés').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setValue(sv(intv?.traitements_realises))
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('etat_decision').setLabel('État | Décision médicale').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setPlaceholder('Stable | Hospitalisation')
        .setValue(etatDecision)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('equipe').setLabel('Médecin | Infirmier(ère)').setStyle(TextInputStyle.Short).setRequired(false)
        .setValue(equipe)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('observations').setLabel('Observations complémentaires').setStyle(TextInputStyle.Paragraph).setRequired(false)
        .setValue(sv(intv?.observations))
    ),
  );
  await interaction.showModal(modal);
}

export async function handleFillDecision(interaction: ModalSubmitInteraction, patientId: string, interventionId: string, client: Client) {
  await interaction.deferReply({ ephemeral: true });

  const examens    = v(interaction.fields.getTextInputValue('examens'));
  const traitements = v(interaction.fields.getTextInputValue('traitements'));
  const etatDec    = interaction.fields.getTextInputValue('etat_decision').split('|');
  const equipeParts = interaction.fields.getTextInputValue('equipe').split('|');
  const observations = v(interaction.fields.getTextInputValue('observations'));

  const intvId = Number(interventionId);
  const patId  = Number(patientId);

  await updateIntervention(intvId, {
    examens_prescrits:    examens,
    traitements_realises: traitements,
    etat_general:         etatDec[0]?.trim() || null,
    decision_medicale:    etatDec[1]?.trim() || null,
    medecin:              equipeParts[0]?.trim() || null,
    infirmier:            equipeParts[1]?.trim() || null,
    observations,
  });

  await refreshDossierEmbed(interaction.guild!, intvId, patId);
  await interaction.editReply('✅ Décision médicale enregistrée.');
  await logBot(client, 'Dossier Patient', `Décision médicale mise à jour pour l\'intervention #${intvId}.`, interaction.user.tag);
}

// ─── Recherche patient ────────────────────────────────────────────────────────
export async function openRecherchePatient(interaction: ButtonInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('modal_recherche_patient')
    .setTitle('🔍 Rechercher un patient');
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('query')
        .setLabel('Nom, Prénom ou Numéro de dossier')
        .setStyle(TextInputStyle.Short).setRequired(true)
    )
  );
  await interaction.showModal(modal);
}

export async function handleRecherchePatient(interaction: ModalSubmitInteraction, _client: Client) {
  await interaction.deferReply({ ephemeral: true });
  const query   = interaction.fields.getTextInputValue('query');
  const results = await findPatient(query);

  if (!results.length) {
    await interaction.editReply(`❌ Aucun patient trouvé pour **"${query}"**.`);
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x2B82CB)
    .setTitle(`🔍 Résultats pour "${query}"`)
    .setDescription(results.slice(0, 10).map((p, i) =>
      `**${i + 1}.** ${p.prenom} ${p.nom} — N°${p.numero_dossier ?? 'N/A'}${p.thread_id ? ` — <#${p.thread_id}>` : ''}`
    ).join('\n'));

  await interaction.editReply({ embeds: [embed] });
}

// ─── Nouvelle intervention sur patient existant ───────────────────────────────
export async function openNewIntervention(interaction: ButtonInteraction, patientId: string) {
  await interaction.deferReply({ ephemeral: true });

  const patId   = Number(patientId);
  const patient = await getPatientById(patId);
  if (!patient)          { await interaction.editReply('❌ Patient introuvable.'); return; }
  if (!patient.thread_id){ await interaction.editReply('❌ Thread patient introuvable.'); return; }

  const intervention = await createIntervention({ patient_id: patId });

  const thread = await interaction.guild!.channels.fetch(patient.thread_id).catch(() => null);
  if (!thread?.isThread()) { await interaction.editReply('❌ Thread introuvable.'); return; }

  const msg = await thread.send({
    embeds: [buildDossierEmbed(patient, intervention)],
    components: buildDossierButtons(patId, intervention.id),
  });
  await updateIntervention(intervention.id, { message_id: msg.id });

  await interaction.editReply(`✅ Nouvelle intervention créée pour **${patient.prenom} ${patient.nom}**.`);
}
