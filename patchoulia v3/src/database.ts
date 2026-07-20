import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
});

export { pool };

export async function query(sql: string, params?: unknown[]) {
  const client = await pool.connect();
  try {
    return await client.query(sql, params);
  } finally {
    client.release();
  }
}

export async function initDatabase() {
  await query(`
    CREATE TABLE IF NOT EXISTS guild_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patients (
      id SERIAL PRIMARY KEY,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      date_naissance TEXT,
      age TEXT,
      sexe TEXT,
      numero_dossier TEXT UNIQUE,
      telephone TEXT,
      adresse TEXT,
      thread_id TEXT UNIQUE,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS interventions (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES patients(id),
      date_admission TEXT,
      heure_admission TEXT,
      mode_arrivee TEXT,
      motif TEXT,
      circonstances TEXT,
      constantes TEXT,
      antecedents TEXT,
      traitements_habituels TEXT,
      allergies TEXT,
      examens_prescrits TEXT,
      traitements_realises TEXT,
      etat_general TEXT,
      decision_medicale TEXT,
      medecin TEXT,
      infirmier TEXT,
      observations TEXT,
      message_id TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS factures (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES patients(id),
      intervention_id INTEGER,
      saline INTEGER DEFAULT 0,
      os_casse INTEGER DEFAULT 0,
      epi INTEGER DEFAULT 0,
      pheny INTEGER DEFAULT 0,
      metro INTEGER DEFAULT 0,
      nalox INTEGER DEFAULT 0,
      morph INTEGER DEFAULT 0,
      bandage INTEGER DEFAULT 0,
      intubation INTEGER DEFAULT 0,
      chest_seal INTEGER DEFAULT 0,
      ncd_kit INTEGER DEFAULT 0,
      transport TEXT DEFAULT '',
      total NUMERIC DEFAULT 0,
      statut TEXT DEFAULT 'impayee',
      thread_id_facture TEXT,
      thread_id_impayee TEXT,
      message_id_facture TEXT,
      message_id_impayee TEXT,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS visites_medicales (
      id SERIAL PRIMARY KEY,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      date_naissance TEXT,
      emploi TEXT,
      bilan_clinique TEXT,
      examen_neurologique TEXT,
      observation TEXT,
      conclusion TEXT,
      medecin TEXT,
      thread_id TEXT,
      message_id TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS pointeuse (
      id SERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      prise_service TIMESTAMPTZ,
      fin_service TIMESTAMPTZ,
      prise_pause TIMESTAMPTZ,
      fin_pause TIMESTAMPTZ,
      total_service_sec INTEGER DEFAULT 0,
      total_pause_sec INTEGER DEFAULT 0,
      statut TEXT DEFAULT 'hors_service',
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS sanctions (
      id SERIAL PRIMARY KEY,
      agent_id TEXT,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      fonction TEXT,
      type_sanction TEXT NOT NULL,
      motif TEXT,
      duree TEXT,
      sanctionne_par TEXT,
      sanctionne_par_id TEXT,
      thread_id TEXT,
      message_id TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS notes_service (
      id SERIAL PRIMARY KEY,
      titre TEXT NOT NULL,
      contenu TEXT NOT NULL,
      auteur_id TEXT,
      auteur_nom TEXT,
      roles_cibles TEXT,
      message_id TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS form_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      step INTEGER DEFAULT 1,
      data JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `);
  // Add new constantes columns (migration idempotente)
  for (const col of ['fc','fr','spo2','tension','temperature','glycemie','gcs','eva']) {
    await query(`ALTER TABLE interventions ADD COLUMN IF NOT EXISTS ${col} TEXT`).catch(() => {});
  }
  // Clean up old sessions on startup
  await query(`DELETE FROM form_sessions WHERE created_at < now() - interval '2 hours'`);
  console.log('✅ Tables PostgreSQL initialisées.');
}

// ─── Guild Config ─────────────────────────────────────────────────────────────
export async function getConfig(key: string): Promise<string | null> {
  const res = await query('SELECT value FROM guild_config WHERE key = $1', [key]);
  return res.rows[0]?.value ?? null;
}

export async function setConfig(key: string, value: string) {
  await query(
    'INSERT INTO guild_config (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2',
    [key, value]
  );
}

// ─── Patients ────────────────────────────────────────────────────────────────
export async function createPatient(data: {
  nom: string; prenom: string; date_naissance?: string | null; age?: string | null;
  sexe?: string | null; numero_dossier?: string | null; telephone?: string | null;
  adresse?: string | null; thread_id?: string | null;
}) {
  const res = await query(
    `INSERT INTO patients (nom, prenom, date_naissance, age, sexe, numero_dossier, telephone, adresse, thread_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [data.nom, data.prenom, data.date_naissance, data.age, data.sexe,
     data.numero_dossier, data.telephone, data.adresse, data.thread_id]
  );
  return res.rows[0] as Patient;
}

export async function findPatient(q: string): Promise<Patient[]> {
  const res = await query(
    `SELECT * FROM patients WHERE LOWER(nom) LIKE LOWER($1) OR LOWER(prenom) LIKE LOWER($1) OR numero_dossier ILIKE $1
     ORDER BY updated_at DESC LIMIT 20`,
    [`%${q}%`]
  );
  return res.rows;
}

export async function getPatientById(id: number): Promise<Patient | undefined> {
  const res = await query('SELECT * FROM patients WHERE id = $1', [id]);
  return res.rows[0];
}

export async function getPatientByThreadId(threadId: string): Promise<Patient | undefined> {
  const res = await query('SELECT * FROM patients WHERE thread_id = $1', [threadId]);
  return res.rows[0];
}

export async function updatePatient(id: number, data: Partial<Patient>) {
  const keys = Object.keys(data).filter(k => k !== 'id');
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const vals = keys.map(k => (data as Record<string, unknown>)[k]);
  await query(
    `UPDATE patients SET ${sets}, updated_at = now() WHERE id = $1`,
    [id, ...vals]
  );
}

export interface Patient {
  id: number; nom: string; prenom: string; date_naissance?: string; age?: string;
  sexe?: string; numero_dossier?: string; telephone?: string; adresse?: string;
  thread_id?: string; created_at: string; updated_at: string;
}

// ─── Interventions ───────────────────────────────────────────────────────────
export interface Intervention {
  id: number; patient_id: number;
  date_admission?: string | null; heure_admission?: string | null;
  mode_arrivee?: string | null; motif?: string | null;
  circonstances?: string | null; constantes?: string | null;
  fc?: string | null; fr?: string | null; spo2?: string | null;
  tension?: string | null; temperature?: string | null;
  glycemie?: string | null; gcs?: string | null; eva?: string | null;
  antecedents?: string | null; traitements_habituels?: string | null;
  allergies?: string | null; examens_prescrits?: string | null;
  traitements_realises?: string | null; etat_general?: string | null;
  decision_medicale?: string | null; medecin?: string | null;
  infirmier?: string | null; observations?: string | null;
  message_id?: string | null; created_at: string;
}

export async function createIntervention(data: Partial<Intervention>): Promise<Intervention> {
  const res = await query(
    `INSERT INTO interventions (patient_id) VALUES ($1) RETURNING *`,
    [data.patient_id]
  );
  return res.rows[0];
}

export async function getInterventionById(id: number): Promise<Intervention | undefined> {
  const res = await query('SELECT * FROM interventions WHERE id = $1', [id]);
  return res.rows[0];
}

export async function updateIntervention(id: number, data: Partial<Intervention>) {
  const ALLOWED = [
    'date_admission','heure_admission','mode_arrivee','motif','circonstances',
    'fc','fr','spo2','tension','temperature','glycemie','gcs','eva',
    'antecedents','traitements_habituels','allergies','examens_prescrits',
    'traitements_realises','etat_general','decision_medicale','medecin',
    'infirmier','observations','message_id',
  ];
  const keys = Object.keys(data).filter(k => ALLOWED.includes(k));
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = ${i + 2}`).join(', ');
  const vals = keys.map(k => (data as Record<string, unknown>)[k]);
  await query(`UPDATE interventions SET ${sets} WHERE id = $1`, [id, ...vals]);
}

// ─── Factures ────────────────────────────────────────────────────────────────
export async function createFacture(data: Record<string, string | number | null>): Promise<Facture> {
  const res = await query(
    `INSERT INTO factures (patient_id, intervention_id, saline, os_casse, epi, pheny, metro, nalox, morph,
      bandage, intubation, chest_seal, ncd_kit, transport, total, statut, thread_id_facture, thread_id_impayee, message_id_facture, message_id_impayee)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
    [
      data.patient_id, data.intervention_id, data.saline, data.os_casse, data.epi, data.pheny,
      data.metro, data.nalox, data.morph, data.bandage, data.intubation, data.chest_seal, data.ncd_kit,
      data.transport, data.total, data.statut, data.thread_id_facture, data.thread_id_impayee,
      data.message_id_facture, data.message_id_impayee,
    ]
  );
  return res.rows[0];
}

export async function getFactureById(id: number): Promise<Facture | undefined> {
  const res = await query('SELECT * FROM factures WHERE id = $1', [id]);
  return res.rows[0];
}

export async function payFacture(id: number) {
  await query(`UPDATE factures SET statut = 'payee', paid_at = now() WHERE id = $1`, [id]);
}

export async function getFacturesByPatient(patientId: number): Promise<Facture[]> {
  const res = await query('SELECT * FROM factures WHERE patient_id = $1 ORDER BY created_at DESC', [patientId]);
  return res.rows;
}

export interface Facture {
  id: number; patient_id: number; intervention_id?: number;
  saline: number; os_casse: number; epi: number; pheny: number; metro: number;
  nalox: number; morph: number; bandage: number; intubation: number; chest_seal: number; ncd_kit: number;
  transport: string; total: number; statut: string;
  thread_id_facture?: string; thread_id_impayee?: string;
  message_id_facture?: string; message_id_impayee?: string;
  paid_at?: string; created_at: string;
}

// ─── Visites médicales ───────────────────────────────────────────────────────
export async function createVisite(data: Record<string, string | null>): Promise<VisiteMedicale> {
  const res = await query(
    `INSERT INTO visites_medicales (nom, prenom, date_naissance, emploi, bilan_clinique, examen_neurologique, observation, conclusion, medecin, thread_id, message_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [data.nom, data.prenom, data.date_naissance, data.emploi, data.bilan_clinique,
     data.examen_neurologique, data.observation, data.conclusion, data.medecin, data.thread_id, data.message_id]
  );
  return res.rows[0];
}

export async function findVisite(q: string): Promise<VisiteMedicale[]> {
  const res = await query(
    `SELECT * FROM visites_medicales WHERE LOWER(nom) LIKE LOWER($1) OR LOWER(prenom) LIKE LOWER($1)
     ORDER BY created_at DESC LIMIT 20`,
    [`%${q}%`]
  );
  return res.rows;
}

export interface VisiteMedicale {
  id: number; nom: string; prenom: string; date_naissance?: string; emploi?: string;
  bilan_clinique?: string; examen_neurologique?: string; observation?: string;
  conclusion?: string; medecin?: string; thread_id?: string; message_id?: string; created_at: string;
}

// ─── Pointeuse ───────────────────────────────────────────────────────────────
export async function getActiveShift(userId: string): Promise<PointeuseRow | undefined> {
  const res = await query(
    `SELECT * FROM pointeuse WHERE user_id = $1 AND statut != 'hors_service' AND fin_service IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return res.rows[0];
}

export async function startShift(userId: string, userName: string): Promise<PointeuseRow> {
  const res = await query(
    `INSERT INTO pointeuse (user_id, user_name, prise_service, statut)
     VALUES ($1,$2,now(),'en_service') RETURNING *`,
    [userId, userName]
  );
  return res.rows[0];
}

export async function endShift(id: number): Promise<PointeuseRow> {
  await query(`UPDATE pointeuse SET fin_service = now(), statut = 'hors_service' WHERE id = $1`, [id]);
  const { rows } = await query('SELECT * FROM pointeuse WHERE id = $1', [id]);
  const row = rows[0] as PointeuseRow;
  if (row.prise_service && row.fin_service) {
    const start = new Date(row.prise_service).getTime();
    const end = new Date(row.fin_service).getTime();
    const pauseSec = row.total_pause_sec || 0;
    const totalSec = Math.max(0, Math.floor((end - start) / 1000) - pauseSec);
    await query('UPDATE pointeuse SET total_service_sec = $1 WHERE id = $2', [totalSec, id]);
    row.total_service_sec = totalSec;
  }
  return row;
}

export async function startPause(id: number) {
  await query(`UPDATE pointeuse SET prise_pause = now(), statut = 'en_pause' WHERE id = $1`, [id]);
}

export async function endPause(id: number) {
  const { rows } = await query('SELECT * FROM pointeuse WHERE id = $1', [id]);
  const row = rows[0] as PointeuseRow;
  if (row.prise_pause) {
    const start = new Date(row.prise_pause).getTime();
    const pauseSec = Math.floor((Date.now() - start) / 1000);
    await query(
      `UPDATE pointeuse SET fin_pause = now(), statut = 'en_service', prise_pause = NULL, total_pause_sec = total_pause_sec + $1 WHERE id = $2`,
      [pauseSec, id]
    );
  }
}

export async function getAllActiveShifts(): Promise<PointeuseRow[]> {
  const res = await query(
    `SELECT * FROM pointeuse WHERE fin_service IS NULL AND statut != 'hors_service' ORDER BY prise_service ASC`
  );
  return res.rows;
}

export async function getShiftHistory(userId: string, limit = 5): Promise<PointeuseRow[]> {
  const res = await query(
    'SELECT * FROM pointeuse WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
    [userId, limit]
  );
  return res.rows;
}

export interface PointeuseRow {
  id: number; user_id: string; user_name: string;
  prise_service?: string; fin_service?: string;
  prise_pause?: string; fin_pause?: string;
  total_service_sec: number; total_pause_sec: number;
  statut: string; created_at: string;
}

// ─── Sanctions ───────────────────────────────────────────────────────────────
export async function createSanction(data: Record<string, string | null>) {
  const res = await query(
    `INSERT INTO sanctions (agent_id, nom, prenom, fonction, type_sanction, motif, duree, sanctionne_par, sanctionne_par_id, thread_id, message_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [data.agent_id, data.nom, data.prenom, data.fonction, data.type_sanction, data.motif,
     data.duree, data.sanctionne_par, data.sanctionne_par_id, data.thread_id, data.message_id]
  );
  return res.rows[0];
}

export async function getSanctionThreadByAgent(agentId: string): Promise<{ thread_id: string } | undefined> {
  const res = await query(
    'SELECT thread_id FROM sanctions WHERE agent_id = $1 AND thread_id IS NOT NULL ORDER BY created_at DESC LIMIT 1',
    [agentId]
  );
  return res.rows[0];
}

// ─── Form Sessions ────────────────────────────────────────────────────────────
export async function createSession(id: string, userId: string, type: string) {
  await query(
    `INSERT INTO form_sessions (id, user_id, type, step, data) VALUES ($1,$2,$3,1,'{}')
     ON CONFLICT (id) DO UPDATE SET step = 1, data = '{}'`,
    [id, userId, type]
  );
}

export async function getSession(id: string): Promise<FormSession | undefined> {
  const res = await query('SELECT * FROM form_sessions WHERE id = $1', [id]);
  return res.rows[0];
}

export async function updateSession(id: string, step: number, data: object) {
  await query('UPDATE form_sessions SET step = $1, data = $2 WHERE id = $3', [step, JSON.stringify(data), id]);
}

export async function deleteSession(id: string) {
  await query('DELETE FROM form_sessions WHERE id = $1', [id]);
}

export interface FormSession {
  id: string; user_id: string; type: string; step: number; data: string | Record<string, unknown>; created_at: string;
}
