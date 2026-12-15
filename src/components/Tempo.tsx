import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  Hourglass,
  LayoutDashboard,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_BATCH,
  MAX_MINUTES,
  TEAM,
  balance,
  clock,
  duration,
  isFullDay,
  overShift,
  overdraft,
  shift,
  span,
  usedOn,
  weekday,
  type Change,
  type Entry,
  type EntryInput,
} from '../lib/team';
import { PortalContainer } from '../lib/portal';
import { DatePicker, DatesPicker, MONTHS, MonthPicker, NumberField, Segmented, Select } from './controls';
import { Lottie, loadLottie } from './lottie';
import savedAnimation from '../assets/lottie/guardado.json';
import removedAnimation from '../assets/lottie/eliminado.json';
import emptyAnimation from '../assets/lottie/sin-registros.json';

type Draft = Omit<Entry, 'id' | 'day'> & {
  id?: number;
  day?: string;
  remove?: boolean;
  /** Horas usadas por días completos: la cantidad no se elige, es la del turno de cada fecha. Solo vive en el formulario. */
  fullDay?: boolean;
  /** Las fechas de un registro nuevo de días completos; se guarda un registro por cada una. */
  days?: string[];
};

const EMPTY: Draft = { person: 0, minutes: 0, activity: '', used: false };
const PEOPLE = TEAM.map(([name], index) => ({ value: index, label: name }));
const KINDS = [
  { value: false, label: 'Horas extra' },
  { value: true, label: 'Horas usadas' },
];
const TABS = ['Resumen', 'Registros', 'Horas usadas', 'Equipo'];
const TAB_ICONS = [LayoutDashboard, ClipboardList, Hourglass, Users];
const TITLES = ['Horas extra', 'Registros', 'Horas usadas', 'Equipo de Marketing'];
/** Índice de la pestaña «Horas usadas». */
const USED = 2;
/** Índice de la pestaña «Equipo»: muestra el historial completo, sin filtrar por mes. */
const TEAM_TAB = 3;
const NO_DAYS = 'Elige al menos un día.';
const MAX_HOURS = MAX_MINUTES / 60;
const LOADING = 'Cargando…';
/** Cuánto dura a la vista la confirmación de guardado; la animación tarda 1.6 s. */
const DONE_MS = 2600;
const OFFLINE = 'No se pudo conectar con la base de datos.';
const ACTIONS = { create: 'Creó', update: 'Editó', delete: 'Eliminó' };
/** Clave de localStorage donde se recuerda quién hace los cambios desde este navegador. */
const AUTHOR_KEY = 'tempo-author';

/** Minutos de las horas extra de la lista, o de las horas usadas si `used` es true. */
const sum = (list: Entry[], used = false) =>
  list.reduce((total, entry) => total + (entry.used === used ? entry.minutes : 0), 0);
const count = (n: number) => n + (n === 1 ? ' registro' : ' registros');
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Merida' }).format(new Date());
/** '2026-12-14' → '14/12/2026' */
const dmy = (day: string) => day.split('-').reverse().join('/');
const kind = (used: boolean) => (used ? 'Usadas' : 'Extra');
/** Como `kind`, pero distingue las horas usadas que son un día completo. */
const label = (entry: Pick<Entry, 'day' | 'used' | 'minutes'>) => (isFullDay(entry) ? 'Día completo' : kind(entry.used));
const MODES = [
  { value: false, label: 'Horas' },
  { value: true, label: 'Días completos' },
];
/** Las fechas que cubre un formulario de días completos: las elegidas si el registro es nuevo, la suya si se edita. */
const fullDays = (draft: Draft) => (draft.id ? [draft.day!] : (draft.days ?? []));
/** Con días completos la cantidad es la suma de los turnos de sus fechas; en otro caso no se toca. */
const withShift = (draft: Draft): Draft =>
  draft.used && draft.fullDay
    ? { ...draft, minutes: fullDays(draft).reduce((total, day) => total + (shift(day)?.minutes ?? 0), 0) }
    : draft;
/** Un registro en una línea, para el registro de cambios. */
const describe = (data: EntryInput) =>
  [TEAM[data.person][0], dmy(data.day), duration(data.minutes), label(data), data.activity].filter(Boolean).join(' · ');

/**
 * Columnas de cada tabla: [encabezado, clase de la celda]. En el celular las filas se muestran como
 * tarjetas y tempo.css acomoda cada celda por su clase.
 */
type Column = readonly [heading: string, name: string];
const COLUMNS: Column[] = [
  ['Integrante', 'who'],
  ['Fecha', 'day'],
  ['Actividad', 'activity'],
  ['Tipo', 'kind'],
  ['Horas', 'length'],
  ['Saldo', 'after'],
  ['', 'edit'],
];
const CHANGE_COLUMNS: Column[] = [
  ['Cuándo', 'at'],
  ['Quién', 'who'],
  ['Cambio', 'action'],
  ['Registro', 'what'],
];

const Skeleton = ({ width }: { width: number }) => <span className="skeleton" style={{ width }} aria-hidden="true" />;

/** Filas de relleno para una tabla mientras cargan los datos; las columnas sin encabezado quedan vacías. */
const skeletonRows = (columns: Column[]) =>
  Array.from({ length: 4 }, (_, row) => (
    <tr key={row}>
      {columns.map(([heading, name]) => (
        <td key={name} className={name}>
          {heading && <Skeleton width={name === 'activity' || name === 'what' ? 170 : 78} />}
        </td>
      ))}
    </tr>
  ));

const FieldError = ({ id, children }: { id: string; children: string }) => (
  <small id={id} className="error" role="alert">
    <TriangleAlert />
    {children}
  </small>
);

class ApiError extends Error {}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || '');
  return data as T;
}

function Wave() {
  return (
    <svg className="wave" viewBox="0 0 1100 180" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="ink">
          <stop stopColor="#b398fc" stopOpacity="0" />
          <stop offset=".4" stopColor="#9970ff" />
          <stop offset="1" stopColor="#6136ef" />
        </linearGradient>
      </defs>
      {Array.from({ length: 54 }, (_, i) => (
        <path
          key={i}
          fill="none"
          stroke="url(#ink)"
          strokeOpacity=".66"
          strokeWidth="1.1"
          d={`M210 ${160 + i} C420 ${220 - i * 4},475 ${-30 + i * 5},675 ${120 + i * 1.5} S920 ${-95 + i * 6},1130 ${44 + i * 1.95}`}
        />
      ))}
    </svg>
  );
}

/** Los minutos se eligen de 5 en 5; si el registro tiene otro valor (1 h 07 min), se conserva como opción. */
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const minuteOptions = (current: number) =>
  (MINUTES.includes(current) ? MINUTES : [...MINUTES, current].sort((a, b) => a - b)).map((value) => ({
    value,
    label: String(value).padStart(2, '0') + ' min',
  }));

export default function Tempo() {
  const [tab, setTab] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [month, setMonth] = useState('');
  const [person, setPerson] = useState(-1);
  /** Quién hace los cambios (índice de TEAM), o -1 si aún no lo ha indicado. */
  const [author, setAuthor] = useState(-1);
  const [form, setForm] = useState<Draft>(EMPTY);
  /** Si ya se intentó guardar: desde entonces los avisos de cada campo se muestran y se actualizan al corregir. */
  const [submitted, setSubmitted] = useState(false);
  /** Intentos de guardar con errores; cada uno lleva el foco al primer campo con problema. */
  const [attempt, setAttempt] = useState(0);
  /** Error que devolvió el servidor al guardar. */
  const [formError, setFormError] = useState('');
  const [status, setStatus] = useState(LOADING);
  const [saving, setSaving] = useState(false);
  /** La confirmación que se muestra tras guardar o eliminar: su título y de quién es el saldo que enseña. */
  const [done, setDone] = useState<{ title: string; person: number; removed: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  /** Si el último Escape se pulsó con una lista o un calendario abierto dentro del formulario. */
  const escapeForPanel = useRef(false);
  const loading = status === LOADING;

  async function load() {
    try {
      const [list, log] = await Promise.all([api<Entry[]>('/api/entries'), api<Change[]>('/api/changes')]);
      setEntries(list);
      setChanges(log);
      setStatus('');
    } catch {
      setStatus(OFFLINE);
    }
  }

  // Con una lista o un calendario abierto en el formulario, Escape debe cerrar solo ese panel. Se anota en la
  // fase de captura, antes de que el panel se cierre, y el diálogo lo consulta en su evento `cancel`.
  useEffect(() => {
    const note = (event: KeyboardEvent) => {
      // Los paneles cerrados pueden seguir en el documento; solo cuenta el que tiene `data-open`.
      if (event.key === 'Escape') {
        escapeForPanel.current = !!dialog.current?.querySelector('[data-slot$="-content"][data-open]');
      }
    };
    window.addEventListener('keydown', note, true);
    return () => window.removeEventListener('keydown', note, true);
  }, []);

  // La confirmación se cierra sola; también con un clic o con Escape.
  useEffect(() => {
    if (!done) return;
    const close = () => setDone(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const timer = setTimeout(close, DONE_MS);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [done]);

  useEffect(() => {
    if (attempt) dialog.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  useEffect(() => {
    setMonth(today().slice(0, 7));
    try {
      const saved = Number(localStorage.getItem(AUTHOR_KEY) ?? -1);
      if (TEAM[saved]) setAuthor(saved);
    } catch {
      // Sin acceso a localStorage (modo privado estricto): se pedirá el nombre en cada visita.
    }
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);

  const [year, monthNumber] = month.split('-').map(Number);

  function shiftMonth(delta: number) {
    setMonth(new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7));
  }

  const monthEntries = entries.filter((entry) => entry.day.startsWith(month));
  const filtered = (tab === TEAM_TAB ? entries : monthEntries).filter(
    (entry) => (person < 0 || person === entry.person) && (tab !== USED || entry.used),
  );
  const visible = tab === 0 ? filtered.slice(0, 5) : filtered;
  const columns = COLUMNS.filter(([heading]) => heading !== 'Saldo' || tab === TEAM_TAB);
  const visibleChanges = changes.filter(
    (change) => person < 0 || change.after?.person === person || change.before?.person === person,
  );

  // Saldo de cada integrante después de cada registro. La API entrega los registros
  // del más reciente al más antiguo, así que se recorren al revés para ir en orden cronológico.
  const balanceAfter = new Map<number, number>();
  const running: number[] = TEAM.map(() => 0);
  for (const entry of [...entries].reverse()) {
    running[entry.person] += (entry.used ? -1 : 1) * entry.minutes;
    balanceAfter.set(entry.id, running[entry.person]);
  }

  /** Un valor que depende de los datos: esqueleto mientras cargan y raya si no se pudo conectar. */
  const pending = (width: number, value: string) => (loading ? <Skeleton width={width} /> : status ? '—' : value);
  const totals = [
    count(filtered.length),
    sum(filtered) && duration(sum(filtered)) + ' extra',
    sum(filtered, true) && duration(sum(filtered, true)) + ' usadas',
  ]
    .filter(Boolean)
    .join(' · ');

  /** Abre el formulario para editar `entry` o, sin él, para un registro nuevo: de horas usadas si `used`, de horas extra si no. */
  function openForm(entry?: Entry, used = false) {
    setFormError('');
    setSubmitted(false);
    // El aviso de «guardado» es una animación: se descarga el reproductor mientras se llena el formulario.
    loadLottie().catch(() => {});
    setForm(
      (entry && { ...entry, fullDay: isFullDay(entry) }) || {
        ...EMPTY,
        used,
        person: Math.max(0, person),
        day: today().startsWith(month) ? today() : month + '-01',
      },
    );
    dialog.current?.showModal();
  }

  /**
   * Aviso si las horas usadas del formulario no caben en el turno de su fecha (o de alguna de sus fechas),
   * contando lo que el integrante ya usó ese día; '' si caben.
   */
  function turnProblem(draft: Draft) {
    if (!draft.used || draft.remove) return '';
    if (draft.fullDay && !draft.id) {
      const list = draft.days ?? [];
      return list.map((day) => overShift(entries, { ...draft, day, minutes: shift(day)?.minutes ?? 0 })).find(Boolean) ?? '';
    }
    return overShift(entries, { ...draft, day: draft.day! }, draft.id);
  }
  /** El aviso de `turnProblem` va en la fecha si hay que cambiar de día; si basta con bajar la cantidad, va en las horas. */
  const turnOnDate = (draft: Draft) => !!draft.fullDay || !shift(draft.day!);

  /** Mismas reglas que valida la API, para avisar sin esperar al servidor. Devuelve el aviso de cada campo con problema. */
  function validate(draft: Draft) {
    const { minutes, id, remove } = draft;
    const problems: { date?: string; amount?: string; author?: string } = {};
    if (author < 0) problems.author = 'Indica quién hace el cambio.';
    if (remove) return problems;
    const whole = draft.used && !!draft.fullDay;
    // Un registro nuevo de días completos necesita al menos una fecha; los demás, una cantidad.
    if (whole && !id && !draft.days?.length) problems.date = NO_DAYS;
    else if (!whole && minutes <= 0) problems.amount = 'Indica cuántas horas.';
    const over = turnProblem(draft);
    if (over && turnOnDate(draft)) problems.date = over;
    else if (over) problems.amount = over;
    const short = problems.date || problems.amount ? '' : overdraft(entries, draft, id);
    if (short) problems.amount = short;
    return problems;
  }

  const problems = submitted ? validate(form) : {};
  /** Saldo del integrante del formulario, sin contar el registro que se está editando. */
  const current = balance(entries, form.person, form.id);
  /** Minutos que el registro del formulario se pasa del saldo; se avisa al momento, sin esperar a guardar. */
  const excess = form.used && form.minutes > 0 ? form.minutes - Math.max(0, current) : 0;
  /** El formulario es de horas usadas por días completos. */
  const fullDay = form.used && !!form.fullDay;
  /** Un registro nuevo de días completos admite varias fechas. */
  const several = fullDay && !form.id;
  const days = fullDay ? fullDays(form) : [];
  /** El turno, cuando es un solo día. */
  const turn = days.length === 1 ? shift(days[0]) : null;
  /** Las horas usadas no caben en el turno de la fecha: se avisa al momento, sin esperar a guardar. */
  const overTurn = turnProblem(form);
  const dateNote = (overTurn && turnOnDate(form) ? overTurn : problems.date) || '';
  /** Aviso bajo la cantidad. El de saldo insuficiente no se repite ahí: es la propia línea del saldo. */
  const amountNote = (overTurn && !turnOnDate(form) ? overTurn : excess <= 0 && problems.amount) || '';
  const amountError = amountNote ? 'amount-error' : excess > 0 ? 'amount-summary' : undefined;
  /** Al usar horas sueltas: el turno de la fecha y lo que el integrante ya usó ese día. */
  const dayTurn = form.used && !fullDay ? shift(form.day!) : null;
  const dayTaken = dayTurn ? usedOn(entries, form.person, form.day!, form.id) : 0;
  /** Días que se pueden tomar completos: con turno y sin horas ya usadas por el integrante. */
  const free = (day: string, who = form.person) => !!shift(day) && !usedOn(entries, who, day);

  async function save(event: FormEvent) {
    event.preventDefault();
    setFormError('');
    if (Object.keys(validate(form)).length) {
      setSubmitted(true);
      setAttempt((times) => times + 1);
      return;
    }
    setSaving(true);
    try {
      const { id, remove } = form;
      const data = { person: form.person, day: form.day!, minutes: form.minutes, activity: form.activity, used: form.used };
      const who = '?author=' + author;
      if (remove) await api(`/api/entries/${id}${who}`, 'DELETE');
      else if (id) await api(`/api/entries/${id}${who}`, 'PUT', data);
      // Días completos: un registro por fecha, cada uno con las horas de su turno; la API los guarda todos o ninguno.
      else if (several) {
        await api('/api/entries' + who, 'POST', days.map((day) => ({ ...data, day, minutes: shift(day)!.minutes })));
      } else await api('/api/entries' + who, 'POST', data);
      try {
        localStorage.setItem(AUTHOR_KEY, String(author));
      } catch {
        // Sin acceso a localStorage: no se recuerda el nombre.
      }
      setMonth((several ? days[0] : form.day!).slice(0, 7));
      // Se conserva el filtro si el registro guardado sigue a la vista; si no, se quita para que aparezca.
      setPerson((current) => (current === form.person ? current : -1));
      await load();
      dialog.current?.close();
      setDone({
        title: remove ? 'Registro eliminado' : several && days.length > 1 ? days.length + ' registros guardados' : 'Registro guardado',
        person: form.person,
        removed: !!remove,
      });
    } catch (error) {
      setFormError((error instanceof ApiError && error.message) || 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    const csv = [
      ['Integrante', 'Fecha', 'Tipo', 'Horas', 'Minutos', 'Actividad'],
      ...filtered.map((entry) => [
        TEAM[entry.person][0],
        entry.day,
        kind(entry.used),
        duration(entry.minutes),
        entry.minutes,
        entry.activity,
      ]),
    ]
      .map((row) =>
        row
          .map((cell) => '"' + String(cell).replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') + '"')
          .join(','),
      )
      .join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    link.download =
      tab === TEAM_TAB ? 'Horas-historial.csv' : (tab === USED ? 'Horas-usadas-' : 'Horas-') + month + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="logo">
            <img src="/icon-192.png" alt="" width={37} height={37} />
            Tempo
          </div>
          <nav>
            {TABS.map((label, index) => {
              const Icon = TAB_ICONS[index];
              return (
                <button
                  key={label}
                  className={tab === index ? 'active' : ''}
                  onClick={() => {
                    setTab(index);
                    setPerson(-1);
                  }}
                >
                  <Icon />
                  {label}
                </button>
              );
            })}
          </nav>
          <div className="workspace">
            <Users /> Marketing
          </div>
        </div>
      </header>

      <main className="wrap" aria-busy={loading}>
        <div className="heading">
          <h1>{TITLES[tab]}</h1>
          {/* «two»: hay dos botones, y en el celular el selector de mes pasa a su propio renglón. */}
          <div className={tab === USED ? 'actions' : 'actions two'}>
            {tab !== TEAM_TAB && (
              <div className="month">
                <button aria-label="Mes anterior" onClick={() => shiftMonth(-1)}>
                  <ChevronLeft />
                </button>
                <MonthPicker value={month} today={today().slice(0, 7)} onChange={setMonth} />
                <button aria-label="Mes siguiente" onClick={() => shiftMonth(1)}>
                  <ChevronRight />
                </button>
              </div>
            )}
            {/* Cada tipo de registro tiene su botón, así el formulario no necesita preguntarlo. */}
            {tab !== USED && (
              <button className="outline" onClick={() => openForm(undefined, true)}>
                <Hourglass />
                Usar horas
              </button>
            )}
            <button className="primary" onClick={() => openForm(undefined, tab === USED)}>
              <Plus />
              {tab === USED ? 'Usar horas' : 'Registrar horas'}
            </button>
          </div>
        </div>

        {status && !loading && (
          <p role="status">
            {status} <button onClick={load}>Reintentar</button>
          </p>
        )}

        {tab === 0 && (
          <section className="hero">
            <Wave />
            <div>
              <b>
                <Clock3 />
                {/* El total es del mes elegido arriba; el saldo de cada persona, en las tarjetas, es de todo su historial. */}
                {/* `month` está vacío en el primer render, hasta que se conoce la fecha de hoy. */}
                {'Horas extra ' + (month ? 'en ' + MONTHS[monthNumber - 1].toLowerCase() + ' de ' + year : 'del mes')}
              </b>
              <strong>{pending(230, duration(sum(monthEntries)))}</strong>
              <div className="meta">
                {/* Cada dato va en su propio bloque para que, si no cabe, baje completo: el ícono nunca se separa de su texto. */}
                <span>
                  <Users />
                  {TEAM.length} integrantes
                </span>
                <i />
                <span>
                  <ClipboardList />
                  {pending(74, count(monthEntries.length))}
                </span>
                <i />
                <span>
                  <Hourglass />
                  {pending(118, duration(sum(monthEntries, true)) + ' usadas')}
                </span>
              </div>
            </div>
          </section>
        )}

        {(tab === 0 || tab === TEAM_TAB) && (
          <div className="cards">
            {TEAM.map(([name, role, initials], index) => {
              const available = balance(entries, index);
              return (
                <button
                  key={name}
                  className={'card c' + index}
                  onClick={() => {
                    setPerson(index);
                    setTab(TEAM_TAB);
                  }}
                >
                  <div className="profile">
                    <span className="avatar">{initials}</span>
                    <div>
                      {name}
                      <small>{role}</small>
                    </div>
                  </div>
                  <div className="numbers">
                    <strong className={available < 0 ? 'danger' : ''}>{pending(126, duration(available))}</strong>
                    <small>disponibles</small>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <section className="panel">
          <div className="tools">
            <h2>
              {tab === 0 ? 'Registros recientes' : tab === TEAM_TAB ? 'Historial completo' : 'Historial mensual'}
            </h2>
            <div className="actions">
              <Select
                className="w-auto rounded-[10px] text-sm font-medium data-[size=default]:h-[38px]"
                icon={<Users />}
                label="Filtrar por integrante"
                value={person}
                options={[{ value: -1, label: 'Todo el equipo' }, ...PEOPLE]}
                onChange={setPerson}
              />
              <button className="outline" onClick={exportCsv}>
                <Download />
                Exportar CSV
              </button>
            </div>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {columns.map(([heading, name]) => (
                    <th key={name}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && skeletonRows(columns)}
                {visible.map((entry) => (
                  <tr key={entry.id}>
                    <td className="who">{TEAM[entry.person][0]}</td>
                    <td className="day">{dmy(entry.day)}</td>
                    <td className="activity">{entry.activity}</td>
                    <td className="kind">
                      <span className={entry.used ? 'tag used' : 'tag'}>{label(entry)}</span>
                    </td>
                    <td className="length">
                      <b>{duration(entry.minutes)}</b>
                    </td>
                    {tab === TEAM_TAB && (
                      <td className={balanceAfter.get(entry.id)! < 0 ? 'after danger' : 'after'}>
                        {duration(balanceAfter.get(entry.id)!)}
                      </td>
                    )}
                    <td className="edit">
                      <button aria-label="Editar registro" onClick={() => openForm(entry)}>
                        <Pencil />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visible.length && !status && (
            <div className="empty">
              <Lottie data={emptyAnimation} loop className="lottie" />
              <b>
                {tab === USED
                  ? 'Sin horas usadas este mes'
                  : tab === TEAM_TAB
                    ? 'Sin registros todavía'
                    : 'Sin registros este mes'}
              </b>
              <span>
                {tab === USED
                  ? 'Usa “Usar horas” cuando alguien salga temprano o entre tarde.'
                  : 'Usa “Registrar horas” para agregar el primero.'}
              </span>
            </div>
          )}
          {filtered.length > 0 && (
            <footer>
              {totals}
              {!tab && filtered.length > 5 && <button onClick={() => setTab(1)}>Ver todos</button>}
            </footer>
          )}
        </section>

        {tab === TEAM_TAB && (
          <section className="panel">
            <div className="tools">
              <h2>Cambios recientes</h2>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {CHANGE_COLUMNS.map(([heading, name]) => (
                      <th key={name}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading && skeletonRows(CHANGE_COLUMNS)}
                  {visibleChanges.map((change) => (
                    <tr key={change.id}>
                      <td className="at">
                        {dmy(change.at.slice(0, 10))} · {clock(change.at.slice(11))}
                      </td>
                      <td className="who">{TEAM[change.author]?.[0] ?? '—'}</td>
                      <td className="action">
                        <span className={'tag ' + change.action}>{ACTIONS[change.action]}</span>
                      </td>
                      <td className="what">
                        {describe(change.after ?? change.before!)}
                        {change.action === 'update' && change.before && <small>Antes: {describe(change.before)}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!visibleChanges.length && !status && (
              <div className="empty">
                <Lottie data={emptyAnimation} loop className="lottie" />
                <b>Sin cambios registrados</b>
                <span>Aquí aparece quién crea, edita o elimina cada registro.</span>
              </div>
            )}
          </section>
        )}

        <p style={{ color: '#626579', fontSize: 14 }}>
          Los registros se guardan en la base de datos del equipo. Exporta un CSV para conservar una copia.
        </p>
      </main>

      <dialog
        ref={dialog}
        aria-labelledby="title"
        onCancel={(event) => {
          if (escapeForPanel.current) event.preventDefault();
          escapeForPanel.current = false;
        }}
      >
        {/* Las listas y el calendario se montan dentro del diálogo; fuera de él quedarían tapados e inertes. */}
        <PortalContainer.Provider value={dialog}>
        {/* noValidate: los avisos los da validate(), no los globos del navegador. */}
        <form onSubmit={save} noValidate>
          <div className="heading">
            <h2 id="title">
              {form.remove
                ? '¿Eliminar registro?'
                : form.id
                  ? 'Editar registro'
                  : form.used
                    ? 'Usar horas'
                    : 'Registrar horas extra'}
            </h2>
            <button type="button" aria-label="Cerrar" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {form.remove ? (
            <p>
              {TEAM[form.person][0]} · {dmy(form.day ?? '')} · {duration(form.minutes)}{' '}
              {form.used ? 'usadas' : 'extra'}
            </p>
          ) : (
            <>
              {/* El tipo lo decide el botón con que se abrió el formulario; solo al editar se puede corregir. */}
              {form.id && (
                <div className="field">
                  Tipo
                  <Segmented
                    className="w-full"
                    label="Tipo"
                    value={form.used}
                    options={KINDS}
                    onChange={(used) => setForm(withShift({ ...form, used }))}
                  />
                </div>
              )}
              <div className="field">
                Integrante
                <Select
                  label="Integrante"
                  value={form.person}
                  options={PEOPLE}
                  // Al cambiar de integrante se sueltan los días que la otra persona ya tiene usados.
                  onChange={(person) =>
                    setForm(withShift({ ...form, person, days: form.days?.filter((day) => free(day, person)) }))
                  }
                />
              </div>
              {form.used && (
                <div className="field">
                  ¿Qué se va a tomar?
                  <Segmented
                    className="w-full"
                    label="Horas o días completos"
                    value={fullDay}
                    options={MODES}
                    onChange={(next) =>
                      setForm(withShift({ ...form, fullDay: next, days: next && free(form.day!) ? [form.day!] : [] }))
                    }
                  />
                </div>
              )}
              <div className="field">
                {several ? 'Fechas' : 'Fecha'}
                {several ? (
                  <DatesPicker
                    label="Fechas"
                    value={days}
                    month={form.day!}
                    today={today()}
                    available={free}
                    max={MAX_BATCH}
                    onChange={(next) => setForm(withShift({ ...form, days: next }))}
                    errorId={dateNote ? 'date-error' : excess > 0 ? 'amount-summary' : undefined}
                  />
                ) : (
                  <DatePicker
                    label="Fecha"
                    value={form.day ?? today()}
                    today={today()}
                    onChange={(day) => setForm(withShift({ ...form, day }))}
                    errorId={dateNote ? 'date-error' : undefined}
                  />
                )}
                {dateNote && <FieldError id="date-error">{dateNote}</FieldError>}
              </div>
              <div className="field" role="group" aria-label="Cantidad de horas">
                {fullDay ? 'Horas que se descuentan' : '¿Cuántas horas?'}
                {fullDay ? (
                  <small>
                    {turn
                      ? 'Turno del ' + weekday(days[0]) + ': de ' + clock(turn.start) + ' a ' + clock(turn.end) + ' · ' + span(turn.minutes)
                      : days.length > 1
                        ? days.length + ' días completos · ' + span(form.minutes) + ' en total'
                        : 'Se descuenta el turno de cada día que elijas.'}
                  </small>
                ) : (
                  <>
                  {dayTurn && (
                    <small>
                      {'Turno del ' + weekday(form.day!) + ': ' + span(dayTurn.minutes)}
                      {dayTaken >= dayTurn.minutes
                        ? ' · ya está usado completo'
                        : dayTaken
                          ? ' · ya hay ' + span(dayTaken) + ' usadas, quedan ' + span(dayTurn.minutes - dayTaken)
                          : ' como máximo ese día'}
                    </small>
                  )}
                  <div className="times">
                    <NumberField
                      className="min-w-0 flex-1"
                      label="Horas"
                      unit="h"
                      max={MAX_HOURS}
                      value={Math.floor(form.minutes / 60)}
                      onChange={(hours) =>
                        setForm((draft) => ({ ...draft, minutes: Math.min(MAX_MINUTES, hours * 60 + (draft.minutes % 60)) }))
                      }
                      errorId={amountError}
                    />
                    <Select
                      className="min-w-0 flex-1"
                      label="Minutos"
                      value={form.minutes % 60}
                      options={minuteOptions(form.minutes % 60)}
                      onChange={(rest) =>
                        setForm((draft) => ({
                          ...draft,
                          minutes: Math.min(MAX_MINUTES, Math.floor(draft.minutes / 60) * 60 + rest),
                        }))
                      }
                      errorId={amountError}
                    />
                  </div>
                  </>
                )}
                <b id="amount-summary" className={excess > 0 ? 'summary danger' : 'summary'} role="status">
                  {excess > 0 ? <TriangleAlert /> : <Clock3 />}
                  {excess <= 0
                    ? 'Saldo actual: ' +
                      duration(current) +
                      (form.minutes ? ' · quedará en ' + duration(current + (form.used ? -1 : 1) * form.minutes) : '')
                    : current > 0
                      ? 'Excede por ' + span(excess) + ': solo hay ' + duration(current) + ' disponibles'
                      : TEAM[form.person][0] + ' no tiene horas disponibles'}
                </b>
                {amountNote && <FieldError id="amount-error">{amountNote}</FieldError>}
              </div>
              <label>
                <span>
                  Actividad <small>(opcional)</small>
                </span>
                <textarea
                  maxLength={500}
                  placeholder={form.used ? 'Ej. salida temprano o entrada tarde' : '¿En qué trabajaste?'}
                  value={form.activity}
                  onChange={(event) => setForm({ ...form, activity: event.target.value })}
                />
              </label>
            </>
          )}
          <div className="field">
            ¿Quién hace el cambio?
            <Select
              label="Quién hace el cambio"
              placeholder="Elige tu nombre"
              value={author}
              options={PEOPLE}
              onChange={setAuthor}
              errorId={problems.author && 'author-error'}
            />
            {problems.author && <FieldError id="author-error">{problems.author}</FieldError>}
          </div>
          {formError && <span role="alert">{formError}</span>}
          <div className="actions">
            {form.id && !form.remove && (
              <button type="button" className="danger" onClick={() => setForm({ ...form, remove: true })}>
                <Trash2 />
                Eliminar
              </button>
            )}
            <button disabled={saving} className="primary">
              {saving ? 'Guardando…' : form.remove ? 'Confirmar eliminación' : 'Guardar registro'}
            </button>
          </div>
        </form>
        </PortalContainer.Provider>
      </dialog>

      {done && (
        <div className="done" onClick={() => setDone(null)}>
          <div role="status">
            <Lottie data={done.removed ? removedAnimation : savedAnimation} className="lottie" />
            <strong>{done.title}</strong>
            <span>
              {'Saldo de ' + TEAM[done.person][0].split(' ')[0] + ': ' + duration(balance(entries, done.person))}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
