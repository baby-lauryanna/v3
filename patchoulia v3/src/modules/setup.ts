import {
  Guild, ChannelType, PermissionFlagsBits, TextChannel, ForumChannel,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder
} from 'discord.js';
import { setConfig } from '../database';
import { TARIFS } from '../utils/format';

export async function setupGuild(guild: Guild, logChannel?: TextChannel) {
  const log = (msg: string) => { console.log(msg); logChannel?.send(msg).catch(() => {}); };

  log('🔧 **Initialisation du bot Patchouila...** Création des salons en cours...');

  const catMed = await guild.channels.create({ name: '🏥 SECRÉTARIAT MÉDICAL', type: ChannelType.GuildCategory });

  const chCreation = await guild.channels.create({
    name: '📋・création-dossier-patient', type: ChannelType.GuildText,
    parent: catMed.id, topic: 'Créer ou rechercher un dossier patient'
  }) as TextChannel;

  const chDossier = await guild.channels.create({
    name: '📁・dossier-patient', type: ChannelType.GuildForum, parent: catMed.id,
    topic: 'Dossiers patients du CHU de Faircroft',
    availableTags: [
      { name: '🟢 Actif', moderated: false },
      { name: '🔴 Décédé', moderated: false },
      { name: '🔵 Transféré', moderated: false },
    ]
  }) as unknown as ForumChannel;

  const chCreationVisite = await guild.channels.create({
    name: '🩺・création-dossier-visite', type: ChannelType.GuildText,
    parent: catMed.id, topic: 'Créer ou rechercher un dossier de visite médicale'
  }) as TextChannel;

  const chVisite = await guild.channels.create({
    name: '📋・dossier-visite-médicale', type: ChannelType.GuildForum, parent: catMed.id,
    topic: 'Dossiers de visites médicales',
    availableTags: [
      { name: '✅ Apte', moderated: false },
      { name: '❌ Inapte', moderated: false },
      { name: '⚠️ Surveillance', moderated: false },
    ]
  }) as unknown as ForumChannel;

  const catFactu = await guild.channels.create({ name: '💰 FACTURATION', type: ChannelType.GuildCategory });

  const chTarifs = await guild.channels.create({
    name: '📊・tarifs', type: ChannelType.GuildText,
    parent: catFactu.id, topic: 'Grille tarifaire du CHU de Faircroft'
  }) as TextChannel;

  const chFactures = await guild.channels.create({
    name: '💳・factures', type: ChannelType.GuildForum, parent: catFactu.id,
    topic: 'Factures par patient',
    availableTags: [{ name: '✅ Payée', moderated: false }, { name: '❌ Impayée', moderated: false }]
  }) as unknown as ForumChannel;

  const chImpayees = await guild.channels.create({
    name: '❌・impayées', type: ChannelType.GuildForum, parent: catFactu.id,
    topic: 'Factures impayées par patient',
    availableTags: [{ name: '⏳ En attente', moderated: false }, { name: '✅ Réglée', moderated: false }]
  }) as unknown as ForumChannel;

  const catPersonnel = await guild.channels.create({ name: '👨‍⚕️ GESTION DU PERSONNEL', type: ChannelType.GuildCategory });

  const chPointeuse = await guild.channels.create({
    name: '⏰・pointeuse', type: ChannelType.GuildText,
    parent: catPersonnel.id, topic: 'Prise et fin de service du personnel'
  }) as TextChannel;

  const chNoteCreation = await guild.channels.create({
    name: '✍️・rédiger-note-service', type: ChannelType.GuildText,
    parent: catPersonnel.id, topic: 'Rédiger une note de service'
  }) as TextChannel;

  const chNoteArchive = await guild.channels.create({
    name: '📝・notes-de-service', type: ChannelType.GuildText,
    parent: catPersonnel.id, topic: 'Archive des notes de service'
  }) as TextChannel;

  const chAvertissement = await guild.channels.create({
    name: '⚠️・avertissements', type: ChannelType.GuildText,
    parent: catPersonnel.id, topic: 'Sanctions disciplinaires'
  }) as TextChannel;

  const chSanction = await guild.channels.create({
    name: '📋・décisions-de-sanction', type: ChannelType.GuildForum, parent: catPersonnel.id,
    topic: 'Historique des sanctions par agent',
    availableTags: [
      { name: '⚠️ Avertissement', moderated: false },
      { name: '🚫 Mise à pied', moderated: false },
      { name: '❌ Renvoi', moderated: false },
    ]
  }) as unknown as ForumChannel;

  const catSys = await guild.channels.create({
    name: '⚙️ SYSTÈME', type: ChannelType.GuildCategory,
    permissionOverwrites: [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }]
  });

  const chLogs = await guild.channels.create({
    name: '📊・logs-bot', type: ChannelType.GuildText,
    parent: catSys.id, topic: 'Logs des actions du bot'
  }) as TextChannel;

  const chRestart = await guild.channels.create({
    name: '🔧・redémarrage-bot', type: ChannelType.GuildText,
    parent: catSys.id, topic: 'Redémarrer les modules du bot'
  }) as TextChannel;

  // Sauvegarde des IDs
  const configs: Record<string, string> = {
    ch_creation_patient: chCreation.id,
    ch_dossier_patient: chDossier.id,
    ch_creation_visite: chCreationVisite.id,
    ch_dossier_visite: chVisite.id,
    ch_tarifs: chTarifs.id,
    ch_factures: chFactures.id,
    ch_impayees: chImpayees.id,
    ch_pointeuse: chPointeuse.id,
    ch_note_creation: chNoteCreation.id,
    ch_note_archive: chNoteArchive.id,
    ch_avertissement: chAvertissement.id,
    ch_sanction: chSanction.id,
    ch_logs: chLogs.id,
    ch_restart: chRestart.id,
    guild_id: guild.id,
  };

  for (const [key, value] of Object.entries(configs)) {
    await setConfig(key, value);
  }

  await postCreationPatientMessage(chCreation);
  await postCreationVisiteMessage(chCreationVisite);
  await postTarifsMessage(chTarifs);
  await postPointeuseMessage(chPointeuse);
  await postNoteCreationMessage(chNoteCreation);
  await postAvertissementMessage(chAvertissement);
  await postRestartMessage(chRestart);

  log(`✅ **Installation terminée !** ${Object.keys(configs).length} salons créés.`);
}

export async function postCreationPatientMessage(channel: TextChannel) {
  const embed = new EmbedBuilder()
    .setColor(0x2B82CB)
    .setTitle('🏥 CHU DE FAIRCROFT — Dossiers Patients')
    .setDescription(
      '**Service des Urgences – Hospitalisation – SMUR**\n\n' +
      'Utilisez les boutons ci-dessous pour créer un nouveau dossier patient ou rechercher un dossier existant par **nom**, **prénom** ou **numéro de dossier**.'
    )
    .setFooter({ text: 'CHU de Faircroft • Secrétariat Médical' }).setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_nouveau_patient').setLabel('📋 Nouveau dossier patient').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('btn_recherche_patient').setLabel('🔍 Rechercher un patient').setStyle(ButtonStyle.Secondary),
  );

  await channel.send({ embeds: [embed], components: [row] });
}

export async function postCreationVisiteMessage(channel: TextChannel) {
  const embed = new EmbedBuilder()
    .setColor(0x2BAB63)
    .setTitle('🩺 CHU DE FAIRCROFT — Visites Médicales')
    .setDescription(
      '**Comment créer un dossier de visite médicale :**\n\n' +
      '1. Cliquez **Nouvelle visite médicale**\n' +
      '2. Remplissez le formulaire en 2 étapes (identité, bilan clinique)\n' +
      '3. Le dossier est automatiquement créé dans **#dossier-visite-médicale**\n\n' +
      'Pour retrouver un dossier existant, utilisez **Rechercher une visite**.'
    )
    .setFooter({ text: 'CHU de Faircroft • Secrétariat Médical' });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_nouvelle_visite').setLabel('🩺 Nouvelle visite médicale').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('btn_recherche_visite').setLabel('🔍 Rechercher une visite').setStyle(ButtonStyle.Secondary),
  );

  await channel.send({ embeds: [embed], components: [row] });
}

export async function postTarifsMessage(channel: TextChannel) {
  const soinsKeys   = ['saline','os_casse','epi','pheny','metro','nalox','morph','bandage','intubation','chest_seal','ncd_kit'];
  const transKeys   = ['ambulance','helico','vehicule','gendarme','pompier'];

  const soinsLines = soinsKeys.map(k => {
    const t = TARIFS[k];
    return `\`${t.code.padEnd(7)}\`  **${t.prix}€** / ${t.unite}  — ${t.label}`;
  }).join('\n');

  const transLines = transKeys.map(k => {
    const t = TARIFS[k];
    const prix = t.prix === 0 ? '**0€** (gratuit)' : `**${t.prix.toLocaleString('fr-FR')}€**`;
    return `\`${t.code.padEnd(7)}\`  ${prix}  — ${t.label}`;
  }).join('\n');

  // ligne de saisie exemple
  const exSoins1 = '`sali | epi | pheny | metro | nalox`';
  const exSoins2 = '`morph | band | intub | ches | ncd`';

  const embed = new EmbedBuilder()
    .setColor(0xF1C40F)
    .setTitle('📊 GRILLE TARIFAIRE — CHU de Faircroft')
    .setDescription('Tarifs officiels du Service de Facturation\n**Code court** = ce que vous tapez dans le formulaire de facture')
    .addFields(
      { name: '💊 Soins & Médicaments', value: soinsLines, inline: false },
      { name: '🚑 Transports',          value: transLines, inline: false },
      {
        name: '✏️ Saisie d\'une facture (ordre des champs)',
        inline: false,
        value:
          `**Champ 1 :** ${exSoins1}\n` +
          `**Champ 2 :** ${exSoins2}\n` +
          `**Champ 3 :** \`os\` — nombre d'os cassés\n` +
          `**Champ 4 :** \`ambu\` | \`helico\` | \`vehicule\` | \`gendarme\` | \`pompier\`\n\n` +
          `💡 Saisissez les quantités séparées par \`|\`  *(0 si non utilisé)*\n` +
          `Exemple : \`2 | 1 | 0 | 0 | 1\` = sali×2, épi×1, nalox×1`,
      },
    )
    .setFooter({ text: 'CHU de Faircroft • Service Facturation' })
    .setTimestamp();

  await channel.send({ embeds: [embed] });
}

export async function postPointeuseMessage(channel: TextChannel) {
  const embed = new EmbedBuilder()
    .setColor(0x9B59B6)
    .setTitle('⏰ POINTEUSE DU PERSONNEL')
    .setDescription(
      'Gérez vos prises et fins de service ici.\n\n' +
      '• **Prise de service** : Déclare votre début de service\n' +
      '• **Fin de service** : Clôture votre service (calcul automatique)\n' +
      '• **Pause déjeuner** : Déclare le début/fin de votre pause\n' +
      '• **Mon résumé** : Affiche votre historique de service\n\n' +
      '👥 **Personnel actuellement en service :** mise à jour en temps réel.'
    )
    .setFooter({ text: 'CHU de Faircroft • Gestion du Personnel' });

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_prise_service').setLabel('🟢 Prise de service').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('btn_fin_service').setLabel('🔴 Fin de service').setStyle(ButtonStyle.Danger),
  );
  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_prise_pause').setLabel('☕ Début de pause').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('btn_fin_pause').setLabel('🔙 Fin de pause').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('btn_resume_service').setLabel('📊 Mon résumé').setStyle(ButtonStyle.Primary),
  );

  await channel.send({ embeds: [embed], components: [row1, row2] });
}

export async function postNoteCreationMessage(channel: TextChannel) {
  const embed = new EmbedBuilder()
    .setColor(0xE67E22)
    .setTitle('📝 RÉDIGER UNE NOTE DE SERVICE')
    .setDescription(
      'Cliquez le bouton ci-dessous pour rédiger une note de service.\n\n' +
      'La note sera **publiée dans #notes-de-service** et les rôles concernés seront **mentionnés automatiquement**.'
    )
    .setFooter({ text: 'CHU de Faircroft • Communication Interne' });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_note_service').setLabel('📝 Rédiger une note').setStyle(ButtonStyle.Primary),
  );

  await channel.send({ embeds: [embed], components: [row] });
}

export async function postAvertissementMessage(channel: TextChannel) {
  const embed = new EmbedBuilder()
    .setColor(0xE74C3C)
    .setTitle('⚠️ SANCTIONS DISCIPLINAIRES')
    .setDescription(
      'Sélectionnez le type de sanction à appliquer.\n\n' +
      '• **Avertissement** : Premier niveau de sanction\n' +
      '• **Mise à pied** : Suspension temporaire avec durée\n' +
      '• **Renvoi** : Licenciement définitif\n\n' +
      'Chaque sanction est enregistrée dans le dossier de l\'agent dans **#décisions-de-sanction**.'
    )
    .setFooter({ text: 'CHU de Faircroft • Direction' });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('btn_avertissement').setLabel('⚠️ Avertissement').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('btn_mise_a_pied').setLabel('🚫 Mise à pied').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('btn_renvoi').setLabel('❌ Renvoi').setStyle(ButtonStyle.Danger),
  );

  await channel.send({ embeds: [embed], components: [row] });
}

export async function postRestartMessage(channel: TextChannel) {
  const embed = new EmbedBuilder()
    .setColor(0x95A5A6)
    .setTitle('🔧 PANEL DE REDÉMARRAGE')
    .setDescription(
      'Redémarrez chaque module indépendamment **sans perte de données**.\n' +
      'Les données sont sauvegardées en base PostgreSQL — seul le message du salon est recréé.\n\n' +
      '⚠️ À utiliser uniquement en cas de dysfonctionnement d\'un module.'
    )
    .setFooter({ text: 'CHU de Faircroft • Administration Système' });

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('rst_patient').setLabel('📋 Dossiers patients').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('rst_visite').setLabel('🩺 Visites médicales').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('rst_tarifs').setLabel('📊 Tarifs').setStyle(ButtonStyle.Secondary),
  );
  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('rst_pointeuse').setLabel('⏰ Pointeuse').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('rst_note').setLabel('📝 Notes de service').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('rst_avertissement').setLabel('⚠️ Sanctions').setStyle(ButtonStyle.Secondary),
  );

  await channel.send({ embeds: [embed], components: [row1, row2] });
}
