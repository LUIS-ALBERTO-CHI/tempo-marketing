import { neon } from '@neondatabase/serverless';

type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS entries (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    person      SMALLINT     NOT NULL CHECK (person BETWEEN 0 AND 2),
    day         DATE         NOT NULL,
    start_time  TIME         NOT NULL,
    end_time    TIME         NOT NULL,
    activity    VARCHAR(500) NOT NULL,
    used        BOOLEAN      NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT entries_no_duplicates UNIQUE (person, day, start_time, end_time),
    CONSTRAINT entries_has_duration CHECK (start_time <> end_time)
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
