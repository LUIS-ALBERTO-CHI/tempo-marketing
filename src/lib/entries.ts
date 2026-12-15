import { db } from './db';
import { MAX_MINUTES, TEAM, overdraft, overShift, type Change, type Entry, type EntryInput } from './team';

const COLUMNS = `id, person,
  to_char(day, 'YYYY-MM-DD') AS day,
  minutes, activity, used`;

/** Los datos de un registro como JSON (un EntryInput), para guardarlos en el registro de cambios. */
const SNAPSHOT = `jsonb_build_object(
  'person', person,
  'day', to_char(day, 'YYYY-MM-DD'),
  'minutes', minutes,
  'activity', activity,
  'used', used)`;

function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Valida el cuerpo de una petición. Devuelve null si algún dato no es válido. */
export function parseEntry(body: unknown): EntryInput | null {
  if (!body || typeof body !== 'object') return null;
  const { person, day, minutes, activity, used } = body as Record<string, unknown>;
  if (typeof used !== 'boolean') return null;
  if (!Number.isInteger(person) || (person as number) < 0 || (person as number) >= TEAM.length) return null;
  if (!isDay(day)) return null;
  if (!Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > MAX_MINUTES) return null;
  if (typeof activity !== 'string') return null;
  // La actividad es opcional: puede venir vacía.
  const text = activity.trim();
  if (text.length > 500) return null;
  return { person: person as number, day, minutes: minutes as number, activity: text, used };
}

/**
 * Aviso si los registros usan, entre todos, más horas de las que dura el turno de su fecha
 * o de las que su integrante tiene disponibles. `id` es el registro que se edita, si lo hay.
 */
export async function checkUse(list: EntryInput[], id?: number): Promise<string> {
  const used = list.filter((entry) => entry.used);
  if (!used.length) return '';
  const entries = await listEntries();
  // Dos registros de la misma petición para el mismo integrante y fecha cuentan juntos contra el turno.
  const byDay = new Map<string, EntryInput>();
  for (const entry of used) {
    const key = entry.person + ' ' + entry.day;
    byDay.set(key, { ...entry, minutes: (byDay.get(key)?.minutes ?? 0) + entry.minutes });
  }
  for (const entry of byDay.values()) {
    const problem = overShift(entries, entry, id);
    if (problem) return problem;
  }
  for (const person of new Set(used.map((entry) => entry.person))) {
    const minutes = used.reduce((total, entry) => total + (entry.person === person ? entry.minutes : 0), 0);
    const problem = overdraft(entries, { person, used: true, minutes }, id);
    if (problem) return problem;
  }
  return '';
}

export async function listEntries(): Promise<Entry[]> {
  const query = await db();
  const rows = await query(`SELECT ${COLUMNS} FROM entries ORDER BY day DESC, id DESC`);
  return rows as unknown as Entry[];
}

/** Quién hace el cambio: el parámetro `?author=` de la URL, un índice de TEAM. Devuelve null si falta o no es válido. */
export function parseAuthor(url: URL): number | null {
  const value = url.searchParams.get('author') ?? '';
  return /^\d$/.test(value) && +value < TEAM.length ? +value : null;
}

// Cada escritura guarda el registro y su línea en `changes` en una sola sentencia,
// para que no pueda quedar un cambio sin anotar (el driver HTTP de Neon no ofrece transacciones interactivas).

/** Crea uno o varios registros a la vez: o se guardan todos, con su línea en `changes`, o ninguno. */
export async function createEntries(list: EntryInput[], author: number): Promise<Entry[]> {
  const query = await db();
  // Los registros viajan como un solo JSON: así la sentencia es la misma para uno que para treinta.
  const rows = await query(
    `WITH added AS (
       INSERT INTO entries (person, day, minutes, activity, used)
       SELECT person, day, minutes, activity, used
       FROM jsonb_to_recordset($1::jsonb) AS new(person smallint, day date, minutes smallint, activity text, used boolean)
       RETURNING *
     ), logged AS (
       INSERT INTO changes (entry_id, action, author, after_data)
       SELECT id, 'create', $2::smallint, ${SNAPSHOT} FROM added
     )
     SELECT ${COLUMNS} FROM added`,
    [JSON.stringify(list), author],
  );
  return rows as unknown as Entry[];
}

/** Si se guarda sin modificar nada, no se anota ningún cambio. */
export async function updateEntry(id: number, entry: EntryInput, author: number): Promise<Entry | undefined> {
  const query = await db();
  const [row] = await query(
    `WITH previous AS (
       SELECT id, ${SNAPSHOT} AS data FROM entries WHERE id = $6
     ), updated AS (
       UPDATE entries SET person = $1, day = $2, minutes = $3, activity = $4, used = $5
       WHERE id = $6 RETURNING *
     ), logged AS (
       INSERT INTO changes (entry_id, action, author, before_data, after_data)
       SELECT updated.id, 'update', $7::smallint, previous.data, ${SNAPSHOT}
       FROM updated JOIN previous ON previous.id = updated.id
       WHERE previous.data IS DISTINCT FROM ${SNAPSHOT}
     )
     SELECT ${COLUMNS} FROM updated`,
    [entry.person, entry.day, entry.minutes, entry.activity, entry.used, id, author],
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

export const INVALID = 'Revisa la cantidad de horas.';
export const NO_AUTHOR = 'Indica quién hace el cambio.';

/** Respuesta para un error de la BD: se anota en el servidor y el cliente recibe un 500 sin detalles. */
export function failure(error: unknown): Response {
  console.error('[tempo]', error);
  return json({ error: '' }, 500);
}
