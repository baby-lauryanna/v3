import { Interaction, Client, ChatInputCommandInteraction, PermissionFlagsBits } from 'discord.js';
import { getConfig } from '../database';
import { logBot } from '../utils/logs';

// Modules
import {
  openNouveauPatientModal, handlePatientStep1,
  openFillAdmission, handleFillAdmission,
  openFillConstantes, handleFillConstantes,
  openFillCirconstances, handleFillCirconstances,
  openFillDecision, handleFillDecision,
  openRecherchePatient, handleRecherchePatient,
  openNewIntervention,
} from '../modules/dossierPatient';
import {
  openFactureModal, handleFactureSubmit, handlePayerFacture,
} from '../modules/facturation';
import {
  openNouvelleVisiteModal, handleVisiteStep1, openVisiteStep2, handleVisiteStep2,
  handleVisiteValider, openRechercheVisite, handleRechercheVisite,
} from '../modules/visiteMedicale';
import {
  handlePriseService, handleFinService, handlePrisePause, handleFinPause, handleResumeService,
} from '../modules/pointeuse';
import { openNoteModal, handleNoteSubmit } from '../modules/noteService';
import {
  openAvertissementModal, openMiseAPiedModal, openRenvoiModal,
  handleAvertissementSubmit, handleMiseAPiedSubmit, handleRenvoiSubmit,
} from '../modules/sanctions';
import { handleRestart } from '../modules/restart';
import { setupGuild } from '../modules/setup';

export async function onInteractionCreate(interaction: Interaction, client: Client) {
  // ─── Slash Commands ──────────────────────────────────────────────────────────
  if (interaction.isChatInputCommand()) {
    await handleSlashCommand(interaction, client);
    return;
  }

  // ─── Buttons ──────────────────────────────────────────────────────────────────
  if (interaction.isButton()) {
    const parts  = interaction.customId.split(':');
    const action = parts[0];
    const arg    = parts[1];   // patientId ou sessionId selon le bouton
    const arg2   = parts[2];   // interventionId pour les boutons fill

    try {
      switch (action) {
        // Dossier patient
        case 'btn_nouveau_patient':     await openNouveauPatientModal(interaction); break;
        case 'btn_recherche_patient':   await openRecherchePatient(interaction); break;
        case 'btn_new_intervention':    await openNewIntervention(interaction, arg!); break;
        case 'btn_fill_admission':      await openFillAdmission(interaction, arg!, arg2!); break;
        case 'btn_fill_constantes':     await openFillConstantes(interaction, arg!, arg2!); break;
        case 'btn_fill_circonstances':  await openFillCirconstances(interaction, arg!, arg2!); break;
        case 'btn_fill_decision':       await openFillDecision(interaction, arg!, arg2!); break;
        case 'btn_creer_facture':       await openFactureModal(interaction, arg!); break;

        // Visite médicale
        case 'btn_nouvelle_visite':     await openNouvelleVisiteModal(interaction); break;
        case 'btn_recherche_visite':    await openRechercheVisite(interaction); break;
        case 'btn_visite_2':            await openVisiteStep2(interaction, arg!); break;
        case 'btn_visite_valider':      await handleVisiteValider(interaction, arg!, client); break;

        // Facturation
        case 'btn_payer_facture':       await handlePayerFacture(interaction, arg!, client); break;

        // Pointeuse
        case 'btn_prise_service':       await handlePriseService(interaction, client); break;
        case 'btn_fin_service':         await handleFinService(interaction, client); break;
        case 'btn_prise_pause':         await handlePrisePause(interaction, client); break;
        case 'btn_fin_pause':           await handleFinPause(interaction, client); break;
        case 'btn_resume_service':      await handleResumeService(interaction); break;

        // Notes de service
        case 'btn_note_service':        await openNoteModal(interaction); break;

        // Sanctions
        case 'btn_avertissement':       await openAvertissementModal(interaction); break;
        case 'btn_mise_a_pied':         await openMiseAPiedModal(interaction); break;
        case 'btn_renvoi':              await openRenvoiModal(interaction); break;

        // Redémarrage
        case 'rst_patient':             await handleRestart(interaction, 'patient', client); break;
        case 'rst_visite':              await handleRestart(interaction, 'visite', client); break;
        case 'rst_tarifs':              await handleRestart(interaction, 'tarifs', client); break;
        case 'rst_pointeuse':           await handleRestart(interaction, 'pointeuse', client); break;
        case 'rst_note':                await handleRestart(interaction, 'note', client); break;
        case 'rst_avertissement':       await handleRestart(interaction, 'avertissement', client); break;

        default:
          console.warn(`[interaction] Bouton inconnu : ${interaction.customId}`);
      }
    } catch (err) {
      console.error(`[interaction] Erreur bouton ${interaction.customId}:`, err);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
      }
    }
    return;
  }

  // ─── Modals ───────────────────────────────────────────────────────────────────
  if (interaction.isModalSubmit()) {
    const parts  = interaction.customId.split(':');
    const action = parts[0];
    const arg    = parts[1];
    const arg2   = parts[2];

    try {
      switch (action) {
        // Dossier patient
        case 'modal_patient_1':            await handlePatientStep1(interaction, client); break;
        case 'modal_recherche_patient':    await handleRecherchePatient(interaction, client); break;
        case 'modal_fill_admission':       await handleFillAdmission(interaction, arg!, arg2!); break;
        case 'modal_fill_constantes':      await handleFillConstantes(interaction, arg!, arg2!); break;
        case 'modal_fill_circonstances':   await handleFillCirconstances(interaction, arg!, arg2!); break;
        case 'modal_fill_decision':        await handleFillDecision(interaction, arg!, arg2!, client); break;

        // Visite médicale
        case 'modal_visite_1':             await handleVisiteStep1(interaction, arg!); break;
        case 'modal_visite_2':             await handleVisiteStep2(interaction, arg!); break;
        case 'modal_recherche_visite':     await handleRechercheVisite(interaction); break;

        // Facturation
        case 'modal_facture_1':            await handleFactureSubmit(interaction, arg!, client); break;

        // Notes
        case 'modal_note_service':         await handleNoteSubmit(interaction, client); break;

        // Sanctions
        case 'modal_sanction_avertissement': await handleAvertissementSubmit(interaction, client); break;
        case 'modal_sanction_mise_a_pied':   await handleMiseAPiedSubmit(interaction, client); break;
        case 'modal_sanction_renvoi':        await handleRenvoiSubmit(interaction, client); break;

        default:
          console.warn(`[interaction] Modal inconnu : ${interaction.customId}`);
      }
    } catch (err) {
      console.error(`[interaction] Erreur modal ${interaction.customId}:`, err);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
      } else if (interaction.deferred) {
        await interaction.editReply('❌ Une erreur est survenue.').catch(() => {});
      }
    }
    return;
  }
}

async function handleSlashCommand(interaction: ChatInputCommandInteraction, client: Client) {
  switch (interaction.commandName) {
    case 'setup': {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: '❌ Cette commande nécessite les droits Administrateur.', ephemeral: true });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      try {
        await setupGuild(interaction.guild!);
        await interaction.editReply('✅ **Installation terminée !** Tous les salons ont été créés. Consultez les logs pour les détails.');
      } catch (err) {
        console.error('[setup]', err);
        await interaction.editReply(`❌ Erreur lors de l'installation : ${(err as Error).message}`);
      }
      break;
    }

    case 'stats': {
      await interaction.deferReply({ ephemeral: true });
      const { query } = await import('../database');
      const [
        { rows: [{ c: patientCount }] },
        { rows: [{ c: interventionCount }] },
        { rows: [{ c: factureCount }] },
        { rows: [{ c: impayeeCount }] },
        { rows: [{ c: visiteCount }] },
        { rows: [{ c: sanctionCount }] },
        { rows: [{ s: totalFacture }] },
        { rows: [{ s: totalImpayee }] },
      ] = await Promise.all([
        query('SELECT COUNT(*) as c FROM patients'),
        query('SELECT COUNT(*) as c FROM interventions'),
        query('SELECT COUNT(*) as c FROM factures'),
        query("SELECT COUNT(*) as c FROM factures WHERE statut = 'impayee'"),
        query('SELECT COUNT(*) as c FROM visites_medicales'),
        query('SELECT COUNT(*) as c FROM sanctions'),
        query('SELECT COALESCE(SUM(total),0) as s FROM factures'),
        query("SELECT COALESCE(SUM(total),0) as s FROM factures WHERE statut = 'impayee'"),
      ]);

      const { EmbedBuilder } = await import('discord.js');
      const embed = new EmbedBuilder()
        .setColor(0x2B82CB)
        .setTitle('📊 Statistiques — CHU de Faircroft')
        .addFields(
          { name: '📋 Patients',         value: `${patientCount}`,                              inline: true },
          { name: '🚑 Interventions',    value: `${interventionCount}`,                         inline: true },
          { name: '🩺 Visites médicales',value: `${visiteCount}`,                               inline: true },
          { name: '💰 Factures total',   value: `${factureCount} (${Number(totalFacture).toFixed(2)}€)`, inline: true },
          { name: '❌ Impayées',         value: `${impayeeCount} (${Number(totalImpayee).toFixed(2)}€)`, inline: true },
          { name: '⚠️ Sanctions',        value: `${sanctionCount}`,                             inline: true },
        )
        .setFooter({ text: 'CHU de Faircroft • Secrétariat' })
        .setTimestamp();

      await interaction.editReply({ embeds: [embed] });
      break;
    }
  }
}
