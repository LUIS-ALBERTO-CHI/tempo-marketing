import { db } from './db';
import { TEAM, overdraft, type Entry, type EntryInput } from './team';

const COLUMNS = `id, person,
  to_char(day, 'YYYY-MM-DD') AS day,
  to_char(start_time, 'HH24:MI') AS "start",
  to_char(end_time, 'HH24:MI') AS "end",
  activity, used`;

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

export async function createEntry(entry: EntryInput): Promise<Entry> {
  const query = await db();
  const [row] = await query(
    `INSERT INTO entries (person, day, start_time, end_time, activity, used)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
    [entry.person, entry.day, entry.start, entry.end, entry.activity, entry.used],
  );
  return row as unknown as Entry;
}

export async function updateEntry(id: number, entry: EntryInput): Promise<Entry | undefined> {
  const query = await db();
  const [row] = await query(
    `UPDATE entries SET person = $1, day = $2, start_time = $3, end_time = $4, activity = $5, used = $6
     WHERE id = $7 RETURNING ${COLUMNS}`,
    [entry.person, entry.day, entry.start, entry.end, entry.activity, entry.used, id],
  );
  return row as unknown as Entry | undefined;
}

export async function deleteEntry(id: number): Promise<void> {
  const query = await db();
  await query('DELETE FROM entries WHERE id = $1', [id]);
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const INVALID = 'Revisa la actividad y las horas de inicio y fin.';

/** Convierte un error de la BD en respuesta: 409 si el horario ya existe, 500 en otro caso. */
export function failure(error: unknown): Response {
  if ((error as { code?: string } | null)?.code === '23505') {
    return json({ error: 'Este horario ya está registrado.' }, 409);
  }
  console.error('[tempo]', error);
  return json({ error: '' }, 500);
}
