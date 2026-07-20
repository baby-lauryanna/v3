import { ButtonInteraction, Client, TextChannel } from 'discord.js';
import { getConfig } from '../database';
import { logBot } from '../utils/logs';
import {
  postCreationPatientMessage, postCreationVisiteMessage, postTarifsMessage,
  postPointeuseMessage, postNoteCreationMessage, postAvertissementMessage
} from './setup';

export async function handleRestart(interaction: ButtonInteraction, module: string, client: Client) {
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild!;

  try {
    const getAndClear = async (configKey: string): Promise<TextChannel | null> => {
      const chId = await getConfig(configKey);
      if (!chId) return null;
      const ch = guild.channels.cache.get(chId) as TextChannel | undefined;
      if (!ch) return null;
      const msgs = await ch.messages.fetch({ limit: 10 });
      for (const msg of msgs.values()) {
        if (msg.author.id === client.user?.id) await msg.delete().catch(() => {});
      }
      return ch;
    };

    switch (module) {
      case 'patient': {
        const ch = await getAndClear('ch_creation_patient');
        if (!ch) { await interaction.editReply('❌ Salon introuvable.'); return; }
        await postCreationPatientMessage(ch);
        await interaction.editReply('✅ **Module Dossiers Patients** redémarré.');
        break;
      }
      case 'visite': {
        const ch = await getAndClear('ch_creation_visite');
        if (!ch) { await interaction.editReply('❌ Salon introuvable.'); return; }
        await postCreationVisiteMessage(ch);
        await interaction.editReply('✅ **Module Visites Médicales** redémarré.');
        break;
      }
      case 'tarifs': {
        const ch = await getAndClear('ch_tarifs');
        if (!ch) { await interaction.editReply('❌ Salon introuvable.'); return; }
        await postTarifsMessage(ch);
        await interaction.editReply('✅ **Grille tarifaire** recréée.');
        break;
      }
      case 'pointeuse': {
        const chId = await getConfig('ch_pointeuse');
        if (!chId) { await interaction.editReply('❌ Salon introuvable.'); return; }
        const ch = guild.channels.cache.get(chId) as TextChannel | undefined;
        if (!ch) { await interaction.editReply('❌ Salon introuvable.'); return; }
        const msgs = await ch.messages.fetch({ limit: 20 });
        for (const msg of msgs.values()) {
          if (msg.author.id === client.user?.id) await msg.delete().catch(() => {});
        }
        await postPointeuseMessage(ch);
        await interaction.editReply('✅ **Module Pointeuse** redémarré. Données préservées.');
        break;
      }
      case 'note': {
        const ch = await getAndClear('ch_note_creation');
        if (!ch) { await interaction.editReply('❌ Salon introuvable.'); return; }
        await postNoteCreationMessage(ch);
        await interaction.editReply('✅ **Module Notes de Service** redémarré.');
        break;
      }
      case 'avertissement': {
        const ch = await getAndClear('ch_avertissement');
        if (!ch) { await interaction.editReply('❌ Salon introuvable.'); return; }
        await postAvertissementMessage(ch);
        await interaction.editReply('✅ **Module Sanctions** redémarré.');
        break;
      }
      default:
        await interaction.editReply('❌ Module inconnu.');
        return;
    }

    await logBot(client, 'Redémarrage module', `Module **${module}** redémarré par **${interaction.user.tag}**.`, interaction.user.tag, 0x95A5A6);
  } catch (err) {
    console.error(err);
    await interaction.editReply(`❌ Erreur lors du redémarrage du module **${module}**.`);
  }
}
