import { neon } from '@neondatabase/serverless';
import { MAX_MINUTES } from './team.ts';

type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

/** Minutos entre dos horas (de tipo TIME); si la segunda es menor, se entiende que es del día siguiente. */
const between = (start: string, end: string) => `(1440 + (EXTRACT(EPOCH FROM ${end} - ${start}) / 60)::int) % 1440`;

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS entries (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    person      SMALLINT     NOT NULL CHECK (person BETWEEN 0 AND 2),
    day         DATE         NOT NULL,
    minutes     SMALLINT     NOT NULL CONSTRAINT entries_amount CHECK (minutes BETWEEN 1 AND ${MAX_MINUTES}),
    activity    VARCHAR(500) NOT NULL,
    used        BOOLEAN      NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
  )`,
  // Para las tablas creadas antes de que existieran las horas usadas.
  `ALTER TABLE entries ADD COLUMN IF NOT EXISTS used BOOLEAN NOT NULL DEFAULT false`,
  // Registro de cambios. No referencia a entries: debe conservar también lo que se elimina.
  `CREATE TABLE IF NOT EXISTS changes (
    id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_id     INTEGER      NOT NULL,
    action       VARCHAR(6)   NOT NULL CHECK (action IN ('create', 'update', 'delete')),
    author       SMALLINT     NOT NULL,
    before_data  JSONB,
    after_data   JSONB,
    changed_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
  )`,
  // Antes cada registro guardaba hora de inicio y de fin; ahora guarda solo la cantidad de horas.
  // En las tablas con el formato anterior se calcula esa cantidad, una sola vez (al terminar, start_time
  // ya no es obligatoria y el bloque no vuelve a entrar). Las horas originales se conservan en
  // start_time y end_time, que ya no se usan; los registros nuevos las dejan vacías.
  `DO $$ BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'entries'
        AND column_name = 'start_time' AND is_nullable = 'NO'
    ) THEN
      ALTER TABLE entries ADD COLUMN IF NOT EXISTS minutes SMALLINT;
      UPDATE entries SET minutes = ${between('start_time', 'end_time')} WHERE minutes IS NULL;
      ALTER TABLE entries
        ALTER COLUMN minutes SET NOT NULL,
        ADD CONSTRAINT entries_minutes CHECK (minutes BETWEEN 1 AND 1440),
        ALTER COLUMN start_time DROP NOT NULL,
        ALTER COLUMN end_time DROP NOT NULL,
        DROP CONSTRAINT IF EXISTS entries_no_duplicates,
        DROP CONSTRAINT IF EXISTS entries_has_duration;
      UPDATE changes SET before_data = before_data || jsonb_build_object('minutes',
        ${between("(before_data->>'start')::time", "(before_data->>'end')::time")})
        WHERE before_data ? 'start' AND NOT before_data ? 'minutes';
      UPDATE changes SET after_data = after_data || jsonb_build_object('minutes',
        ${between("(after_data->>'start')::time", "(after_data->>'end')::time")})
        WHERE after_data ? 'start' AND NOT after_data ? 'minutes';
    END IF;
  END $$`,
  // El tope de un registro era de 24 horas (restricción entries_minutes); ahora es MAX_MINUTES.
  `DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'entries_amount' AND conrelid = 'entries'::regclass
    ) THEN
      ALTER TABLE entries
        DROP CONSTRAINT IF EXISTS entries_minutes,
        ADD CONSTRAINT entries_amount CHECK (minutes BETWEEN 1 AND ${MAX_MINUTES});
    END IF;
  END $$`,
];

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL || import.meta.env.DATABASE_URL;

  if (url) {
    const sql = neon(url);
    return (text, params = []) => sql.query(text, params);
  }
  if (import.meta.env.DEV) {
    // Sin DATABASE_URL en desarrollo: Postgres embebido (PGlite) guardado en .data/,
    // para poder trabajar con el mismo SQL sin conexión a Neon.
    const { PGlite } = await import('@electric-sql/pglite');
    const { mkdirSync } = await import('node:fs');
    mkdirSync('./.data', { recursive: true });
    const local = new PGlite('./.data/pglite');
    console.warn('[tempo] DATABASE_URL no está definida: usando la base local .data/pglite');
    return async (text, params = []) => (await local.query<Row>(text, params)).rows;
  }
  throw new Error('Falta la variable de entorno DATABASE_URL');
}

// La conexión se guarda en globalThis para reutilizarla entre recargas en caliente.
const store = globalThis as typeof globalThis & { __tempoDb?: Promise<Query> };

// El esquema se aplica una vez por carga de este módulo, no por conexión:
// así un cambio de esquema surte efecto sin reiniciar `astro dev`.
let ready: Promise<Query> | undefined;

async function prepare(): Promise<Query> {
  const query = await (store.__tempoDb ??= connect().catch((error) => {
    store.__tempoDb = undefined;
    throw error;
  }));
  for (const statement of SCHEMA) await query(statement);
  return query;
}

export function db(): Promise<Query> {
  return (ready ??= prepare().catch((error) => {
    ready = undefined;
    throw error;
  }));
}
