import { db } from './db';
import { TEAM, overdraft, type Change, type Entry, type EntryInput } from './team';

const COLUMNS = `id, person,
  to_char(day, 'YYYY-MM-DD') AS day,
  to_char(start_time, 'HH24:MI') AS "start",
  to_char(end_time, 'HH24:MI') AS "end",
  activity, used`;

/** Los datos de un registro como JSON (un EntryInput), para guardarlos en el registro de cambios. */
const SNAPSHOT = `jsonb_build_object(
  'person', person,
  'day', to_char(day, 'YYYY-MM-DD'),
  'start', to_char(start_time, 'HH24:MI'),
  'end', to_char(end_time, 'HH24:MI'),
  'activity', activity,
  'used', used)`;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Valida el cuerpo de una petición. Devuelve null si algún dato no es válido. */
export function parseEntry(body: unknown): EntryInput | null {
  if (!body || typeof body !== 'object') return null;
  const { person, day, start, end, activity, used } = body as Record<string, unknown>;
  if (typeof used !== 'boolean') return null;
  if (!Number.isInteger(person) || (person as number) < 0 || (person as number) >= TEAM.length) return null;
  if (!isDay(day)) return null;
  if (typeof start !== 'string' || typeof end !== 'string') return null;
  if (!TIME.test(start) || !TIME.test(end) || start === end) return null;
  if (typeof activity !== 'string') return null;
  const text = activity.trim();
  if (!text || text.length > 500) return null;
  return { person: person as number, day, start, end, activity: text, used };
}

/** Aviso si el registro usa más horas de las disponibles. `id` es el registro que se edita, si lo hay. */
export async function checkBalance(entry: EntryInput, id?: number): Promise<string> {
  return entry.used ? overdraft(await listEntries(), entry, id) : '';
}

export async function listEntries(): Promise<Entry[]> {
  const query = await db();
  const rows = await query(`SELECT ${COLUMNS} FROM entries ORDER BY day DESC, start_time DESC, id DESC`);
  return rows as unknown as Entry[];
}

/** Quién hace el cambio: el parámetro `?author=` de la URL, un índice de TEAM. Devuelve null si falta o no es válido. */
export function parseAuthor(url: URL): number | null {
  const value = url.searchParams.get('author') ?? '';
  return /^\d$/.test(value) && +value < TEAM.length ? +value : null;
}

// Cada escritura guarda el registro y su línea en `changes` en una sola sentencia,
// para que no pueda quedar un cambio sin anotar (el driver HTTP de Neon no ofrece transacciones interactivas).

export async function createEntry(entry: EntryInput, author: number): Promise<Entry> {
  const query = await db();
  const [row] = await query(
    `WITH added AS (
       INSERT INTO entries (person, day, start_time, end_time, activity, used)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
     ), logged AS (
       INSERT INTO changes (entry_id, action, author, after_data)
       SELECT id, 'create', $7::smallint, ${SNAPSHOT} FROM added
     )
     SELECT ${COLUMNS} FROM added`,
    [entry.person, entry.day, entry.start, entry.end, entry.activity, entry.used, author],
  );
  return row as unknown as Entry;
}

/** Si se guarda sin modificar nada, no se anota ningún cambio. */
export async function updateEntry(id: number, entry: EntryInput, author: number): Promise<Entry | undefined> {
  const query = await db();
  const [row] = await query(
    `WITH previous AS (
       SELECT id, ${SNAPSHOT} AS data FROM entries WHERE id = $7
     ), updated AS (
       UPDATE entries SET person = $1, day = $2, start_time = $3, end_time = $4, activity = $5, used = $6
       WHERE id = $7 RETURNING *
     ), logged AS (
       INSERT INTO changes (entry_id, action, author, before_data, after_data)
       SELECT updated.id, 'update', $8::smallint, previous.data, ${SNAPSHOT}
       FROM updated JOIN previous ON previous.id = updated.id
       WHERE previous.data IS DISTINCT FROM ${SNAPSHOT}
     )
     SELECT ${COLUMNS} FROM updated`,
    [entry.person, entry.day, entry.start, entry.end, entry.activity, entry.used, id, author],
  );
  return row as unknown as Entry | undefined;
}

export async function deleteEntry(id: number, author: number): Promise<void> {
  const query = await db();
  await query(
    `WITH removed AS (DELETE FROM entries WHERE id = $1 RETURNING *)
     INSERT INTO changes (entry_id, action, author, before_data)
     SELECT id, 'delete', $2::smallint, ${SNAPSHOT} FROM removed`,
    [id, author],
  );
}

/** Los 200 cambios más recientes, del más nuevo al más antiguo. */
export async function listChanges(): Promise<Change[]> {
  const query = await db();
  const rows = await query(
    `SELECT id, action, author, before_data AS "before", after_data AS "after",
       to_char(changed_at AT TIME ZONE 'America/Merida', 'YYYY-MM-DD HH24:MI') AS "at"
     FROM changes ORDER BY id DESC LIMIT 200`,
  );
  return rows as unknown as Change[];
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const INVALID = 'Revisa la actividad y las horas de inicio y fin.';
export const NO_AUTHOR = 'Indica quién hace el cambio.';

/** Convierte un error de la BD en respuesta: 409 si el horario ya existe, 500 en otro caso. */
export function failure(error: unknown): Response {
  if ((error as { code?: string } | null)?.code === '23505') {
    return json({ error: 'Este horario ya está registrado.' }, 409);
  }
  console.error('[tempo]', error);
  return json({ error: '' }, 500);
}
