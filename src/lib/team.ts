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
  /** HH:MM */
  start: string;
  /** HH:MM */
  end: string;
  activity: string;
  /** false: horas extra, se abonan al saldo. true: horas usadas, se descuentan. */
  used: boolean;
}

export type EntryInput = Omit<Entry, 'id'>;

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

/** Minutos entre inicio y fin; si el fin es menor, el turno termina al día siguiente. */
export function minutes({ start, end }: Pick<Entry, 'start' | 'end'>) {
  const toMinutes = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3);
  return (1440 + toMinutes(end) - toMinutes(start)) % 1440;
}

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
      entry.person !== person || entry.id === except ? total : total + (entry.used ? -1 : 1) * minutes(entry),
    0,
  );
}

/** Aviso si el registro usa más horas de las que el integrante tiene disponibles; '' si no hay problema. */
export function overdraft(entries: Entry[], entry: Pick<Entry, 'person' | 'used' | 'start' | 'end'>, except?: number) {
  if (!entry.used) return '';
  const available = Math.max(0, balance(entries, entry.person, except));
  if (minutes(entry) <= available) return '';
  const name = TEAM[entry.person][0];
  return available ? `${name} solo tiene ${duration(available)} disponibles.` : `${name} no tiene horas disponibles.`;
}
