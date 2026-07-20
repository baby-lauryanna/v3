export function secondsToHMS(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}h ${m}m ${s}s`;
}

export function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
  } catch {
    return iso;
  }
}

export function genId(): string {
  return Math.random().toString(36).substring(2, 10);
}

// code = ce que l'agent saisit dans le formulaire
// clé = nom de la colonne en base de données
export const TARIFS: Record<string, { code: string; label: string; prix: number; unite: string }> = {
  saline:     { code: 'sali',    label: 'Saline',         prix: 50,   unite: 'poche' },
  os_casse:   { code: 'os',      label: 'Os cassé',        prix: 150,  unite: 'os' },
  epi:        { code: 'epi',     label: 'Épinéphrine',     prix: 40,   unite: 'dose' },
  pheny:      { code: 'pheny',   label: 'Phénylédrine',    prix: 40,   unite: 'dose' },
  metro:      { code: 'metro',   label: 'Métronidazole',   prix: 40,   unite: 'dose' },
  nalox:      { code: 'nalox',   label: 'Naloxone',        prix: 40,   unite: 'dose' },
  morph:      { code: 'morph',   label: 'Morphine',        prix: 40,   unite: 'dose' },
  bandage:    { code: 'band',    label: 'Bandage',         prix: 30,   unite: 'bandage' },
  intubation: { code: 'intub',   label: 'Intubation',      prix: 80,   unite: 'procédure' },
  chest_seal: { code: 'ches',    label: 'Chest Seal',      prix: 300,  unite: 'unité' },
  ncd_kit:    { code: 'ncd',     label: 'NCD Kit',         prix: 200,  unite: 'kit' },
  ambulance:  { code: 'ambu',    label: 'Ambulance',       prix: 500,  unite: 'trajet' },
  helico:     { code: 'helico',  label: 'Hélicoptère',     prix: 1000, unite: 'trajet' },
  vehicule:   { code: 'vehicule',label: 'Véhicule perso.', prix: 0,    unite: 'trajet' },
  gendarme:   { code: 'gendarme',label: 'Gendarmerie',     prix: 0,    unite: 'trajet' },
  pompier:    { code: 'pompier', label: 'Pompiers',        prix: 0,    unite: 'trajet' },
};

// Reverse lookup : code court → clé DB (pour le transport)
export const TRANSPORT_CODE_TO_KEY: Record<string, string> = {
  ambu:     'ambulance',
  helico:   'helico',
  vehicule: 'vehicule',
  gendarme: 'gendarme',
  pompier:  'pompier',
};

const SOINS_KEYS = ['saline','os_casse','epi','pheny','metro','nalox','morph','bandage','intubation','chest_seal','ncd_kit'] as const;
type SoinKey = typeof SOINS_KEYS[number];

type FactureData = { [K in SoinKey]?: number } & { transport?: string };

export function calcFacture(data: FactureData): number {
  let total = 0;
  for (const item of SOINS_KEYS) {
    const qty = Number(data[item] ?? 0);
    total += qty * (TARIFS[item]?.prix ?? 0);
  }
  // transport : accepte code court (ambu) ou clé DB (ambulance)
  const transportKey = data.transport
    ? (TRANSPORT_CODE_TO_KEY[data.transport] ?? data.transport)
    : undefined;
  if (transportKey && TARIFS[transportKey]) {
    total += TARIFS[transportKey].prix;
  }
  return total;
}

export function buildFactureLines(data: FactureData): string {
  const lines: string[] = [];
  for (const item of SOINS_KEYS) {
    const qty = Number(data[item] ?? 0);
    if (qty > 0) {
      const t = TARIFS[item];
      lines.push(`• **${t.code.toUpperCase()}** — ${t.label} × ${qty} = **${qty * t.prix}€**`);
    }
  }
  const transportKey = data.transport
    ? (TRANSPORT_CODE_TO_KEY[data.transport] ?? data.transport)
    : undefined;
  if (transportKey && TARIFS[transportKey]) {
    const t = TARIFS[transportKey];
    lines.push(`• **Transport** — ${t.label} = **${t.prix}€**`);
  }
  return lines.join('\n') || '_Aucun soin enregistré_';
}
