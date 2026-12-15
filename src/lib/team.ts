/** Integrantes del equipo: [nombre, puesto, iniciales]. El índice es el valor de `person` en la BD. */
export const TEAM = [
  ['María José Azcorra', 'Jefa de Marketing', 'MJ'],
  ['María Julia Valdez', 'Community Manager', 'MV'],
  ['Gonzalo Rodríguez', 'Diseñador Gráfico', 'GR'],
] as const;

export interface Entry {
  id: number;
  person: number;
  /** YYYY-MM-DD */
  day: string;
  /** Cantidad de horas del registro, en minutos (90 = 1 h 30 min). */
  minutes: number;
  /** Opcional: '' si no se anotó. */
  activity: string;
  /** false: horas extra, se abonan al saldo. true: horas usadas, se descuentan. */
  used: boolean;
}

export type EntryInput = Omit<Entry, 'id'>;

/** Tope de un registro: 500 horas. Alcanza para anotar de una vez horas acumuladas de varios días. */
export const MAX_MINUTES = 500 * 60;
/** Tope de registros que se crean juntos (varios días completos en una sola operación). */
export const MAX_BATCH = 31;

/** Una línea del registro de cambios: quién creó, editó o eliminó un registro, y cómo era antes y después. */
export interface Change {
  id: number;
  action: 'create' | 'update' | 'delete';
  /** Índice en TEAM de quien hizo el cambio, tal como lo indicó en el formulario (la app no tiene inicio de sesión). */
  author: number;
  before: EntryInput | null;
  after: EntryInput | null;
  /** YYYY-MM-DD HH:MM, hora de Mérida */
  at: string;
}

/**
 * Turno de cada día de la semana, de domingo (0) a sábado (6): [entrada, salida] en 'HH:MM', o null si no se trabaja.
 * Quien falta un día completo usa las horas de ese turno.
 */
const WEEKDAY = ['08:00', '18:00'] as const;
export const SHIFTS = [null, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, ['08:00', '14:00']] as const;

/** El turno de una fecha 'YYYY-MM-DD', con su duración en minutos; null si ese día no hay turno. */
export function shift(day: string) {
  const hours = SHIFTS[new Date(day + 'T00:00:00Z').getUTCDay()];
  if (!hours) return null;
  const [start, end] = hours;
  const at = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3);
  return { start, end, minutes: at(end) - at(start) };
}

/**
 * Si un registro es un día completo: horas usadas por justo lo que dura el turno de su fecha.
 * No se guarda aparte; usar 10 h un martes y faltar ese martes son el mismo registro.
 */
export const isFullDay = (entry: Pick<Entry, 'day' | 'used' | 'minutes'>) =>
  entry.used && shift(entry.day)?.minutes === entry.minutes;

/** Hora en formato de 12 horas: '18:30' → '6:30 p. m.' */
export function clock(time: string) {
  const hour = +time.slice(0, 2);
  return ((hour + 11) % 12) + 1 + time.slice(2) + (hour < 12 ? ' a. m.' : ' p. m.');
}

export function duration(total: number) {
  const abs = Math.abs(total);
  return (total < 0 ? '−' : '') + Math.floor(abs / 60) + ' h ' + String(abs % 60).padStart(2, '0') + ' min';
}

/** Saldo de un integrante en minutos: horas extra menos horas usadas. `except` omite el registro que se está editando. */
export function balance(entries: Entry[], person: number, except?: number) {
  return entries.reduce(
    (total, entry) =>
      entry.person !== person || entry.id === except ? total : total + (entry.used ? -1 : 1) * entry.minutes,
    0,
  );
}

/** Duración para avisos: 30 → '30 min', 60 → '1 h', 90 → '1 h 30 min'. */
export const span = (total: number) =>
  [Math.floor(total / 60) && Math.floor(total / 60) + ' h', total % 60 && (total % 60) + ' min'].filter(Boolean).join(' ');

const WEEKDAY_NAME = new Intl.DateTimeFormat('es-MX', { weekday: 'long', timeZone: 'UTC' });
/** '2026-12-15' → 'martes' */
export const weekday = (day: string) => WEEKDAY_NAME.format(new Date(day + 'T00:00:00Z'));

/** Minutos que un integrante ya usó en una fecha. `except` omite el registro que se está editando. */
export function usedOn(entries: Entry[], person: number, day: string, except?: number) {
  return entries.reduce(
    (total, entry) =>
      entry.used && entry.person === person && entry.day === day && entry.id !== except ? total + entry.minutes : total,
    0,
  );
}

/**
 * Aviso si el registro usa, sumado a lo ya usado ese día, más horas de las que dura el turno de su fecha:
 * no se puede faltar más de lo que se trabaja. '' si no hay problema.
 */
export function overShift(entries: Entry[], entry: Pick<Entry, 'person' | 'day' | 'used' | 'minutes'>, except?: number) {
  if (!entry.used) return '';
  const turn = shift(entry.day);
  const when = `${weekday(entry.day)} ${entry.day.slice(8)}/${entry.day.slice(5, 7)}`;
  if (!turn) return `El ${when} no hay turno: no se pueden usar horas ese día.`;
  const taken = usedOn(entries, entry.person, entry.day, except);
  if (taken + entry.minutes <= turn.minutes) return '';
  if (!taken) return `El turno del ${when} es de ${span(turn.minutes)}. Para usar más horas, repártelas en varios días.`;
  if (taken >= turn.minutes) return `El ${when} ya tiene usado su turno completo (${span(turn.minutes)}).`;
  return `El ${when} ya tiene ${span(taken)} usadas de un turno de ${span(turn.minutes)}: quedan ${span(turn.minutes - taken)}.`;
}

/** Aviso si el registro usa más horas de las que el integrante tiene disponibles; '' si no hay problema. */
export function overdraft(entries: Entry[], entry: Pick<Entry, 'person' | 'used' | 'minutes'>, except?: number) {
  if (!entry.used) return '';
  const available = Math.max(0, balance(entries, entry.person, except));
  if (entry.minutes <= available) return '';
  const name = TEAM[entry.person][0];
  return available ? `${name} solo tiene ${duration(available)} disponibles.` : `${name} no tiene horas disponibles.`;
}
