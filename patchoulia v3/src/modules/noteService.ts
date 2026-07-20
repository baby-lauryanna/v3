import {
  ButtonInteraction, ModalSubmitInteraction, ModalBuilder,
  TextInputBuilder, TextInputStyle, ActionRowBuilder, EmbedBuilder,
  TextChannel, Client
} from 'discord.js';
import { getConfig } from '../database';
import { logBot } from '../utils/logs';

export async function openNoteModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('modal_note_service')
    .setTitle('📝 Rédiger une note de service');

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('titre').setLabel('Objet / Titre de la note').setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('contenu').setLabel('Contenu de la note').setStyle(TextInputStyle.Paragraph).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('roles').setLabel('Rôles à notifier (séparés par virgule)')
        .setPlaceholder('Ex: Médecin, Infirmier, Urgentiste')
        .setStyle(TextInputStyle.Short).setRequired(false)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('destinataires').setLabel('Destinataires (ou "Tout le personnel")')
        .setStyle(TextInputStyle.Short).setRequired(false)
    ),
  );

  await interaction.showModal(modal);
}

export async function handleNoteSubmit(interaction: ModalSubmitInteraction, client: Client) {
  await interaction.deferReply({ ephemeral: true });

  const titre = interaction.fields.getTextInputValue('titre');
  const contenu = interaction.fields.getTextInputValue('contenu');
  const rolesInput = interaction.fields.getTextInputValue('roles') || '';
  const destinataires = interaction.fields.getTextInputValue('destinataires') || '';

  const guild = interaction.guild!;
  const archiveId = await getConfig('ch_note_archive');
  if (!archiveId) { await interaction.editReply('❌ Salon archive notes introuvable. Lancez /setup.'); return; }

  const archiveChannel = guild.channels.cache.get(archiveId) as TextChannel | undefined;
  if (!archiveChannel) { await interaction.editReply('❌ Salon archive introuvable.'); return; }

  const roleMentions: string[] = [];
  if (rolesInput.trim()) {
    const roleNames = rolesInput.split(',').map(r => r.trim().toLowerCase()).filter(Boolean);
    for (const roleName of roleNames) {
      const role = guild.roles.cache.find(r => r.name.toLowerCase().includes(roleName));
      if (role) roleMentions.push(`<@&${role.id}>`);
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0xE67E22)
    .setTitle(`📝 NOTE DE SERVICE — ${titre}`)
    .setDescription(contenu)
    .addFields(
      { name: '👤 Émetteur', value: interaction.user.tag, inline: true },
      { name: '📅 Date', value: new Date().toLocaleDateString('fr-FR'), inline: true },
    );

  if (destinataires) embed.addFields({ name: '📢 Destinataires', value: destinataires, inline: false });
  embed.setFooter({ text: 'CHU de Faircroft • Note de Service' }).setTimestamp();

  const content = roleMentions.length > 0 ? `${roleMentions.join(' ')} — Nouvelle note de service` : undefined;
  await archiveChannel.send({ content, embeds: [embed] });

  await interaction.editReply(`✅ **Note de service publiée** dans <#${archiveId}>.\n${roleMentions.length > 0 ? `Personnel notifié : ${roleMentions.join(', ')}` : 'Aucun rôle mentionné.'}`);
  await logBot(client, 'Note de service', `**${interaction.user.tag}** a rédigé une note : _${titre}_.`, interaction.user.tag, 0xE67E22);
}
