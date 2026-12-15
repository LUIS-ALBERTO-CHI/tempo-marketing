import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  FileClock,
  Hourglass,
  LayoutDashboard,
  Pencil,
  Plus,
  Timer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  TEAM,
  balance,
  clock,
  duration,
  minutes,
  overdraft,
  type Change,
  type Entry,
  type EntryInput,
} from '../lib/team';
import { PortalContainer } from '../lib/portal';
import { DatePicker, MonthPicker, Segmented, Select } from './controls';

type Draft = Omit<Entry, 'id' | 'day'> & { id?: number; day?: string; remove?: boolean };

const EMPTY: Draft = { person: 0, start: '', end: '', activity: '', used: false };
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
const LOADING = 'Cargando…';
const OFFLINE = 'No se pudo conectar con la base de datos.';
const ACTIONS = { create: 'Creó', update: 'Editó', delete: 'Eliminó' };
/** Clave de localStorage donde se recuerda quién hace los cambios desde este navegador. */
const AUTHOR_KEY = 'tempo-author';

/** Minutos de las horas extra de la lista, o de las horas usadas si `used` es true. */
const sum = (list: Entry[], used = false) =>
  list.reduce((total, entry) => total + (entry.used === used ? minutes(entry) : 0), 0);
const count = (n: number) => n + (n === 1 ? ' registro' : ' registros');
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Merida' }).format(new Date());
/** '2026-12-14' → '14/12/2026' */
const dmy = (day: string) => day.split('-').reverse().join('/');
const kind = (used: boolean) => (used ? 'Usadas' : 'Extra');
/** Un registro en una línea, para el registro de cambios. */
const describe = (data: EntryInput) =>
  [
    TEAM[data.person][0],
    dmy(data.day),
    clock(data.start) + ' – ' + clock(data.end),
    kind(data.used),
    data.activity,
  ].join(' · ');

const Skeleton = ({ width }: { width: number }) => <span className="skeleton" style={{ width }} aria-hidden="true" />;

/** Filas de relleno para una tabla mientras cargan los datos; las columnas sin encabezado quedan vacías. */
const skeletonRows = (headings: string[]) =>
  Array.from({ length: 4 }, (_, row) => (
    <tr key={row}>
      {headings.map((heading, column) => (
        <td key={column}>{heading && <Skeleton width={column === 3 ? 170 : 78} />}</td>
      ))}
    </tr>
  ));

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

const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
const PERIODS = [
  { value: 'am', label: 'a. m.' },
  { value: 'pm', label: 'p. m.' },
];

/**
 * Selector de hora en formato de 12 horas. Entrega 'HH:MM' en 24 h, o '' mientras falte alguna parte.
 * Solo lee `value` al montarse: para cargar otra hora hay que cambiarle la `key`.
 */
function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (time: string) => void }) {
  const [parts, setParts] = useState(() => {
    if (!value) return { hour: '', minute: '', period: '' };
    const hour = +value.slice(0, 2);
    return { hour: String(((hour + 11) % 12) + 1), minute: value.slice(3), period: hour < 12 ? 'am' : 'pm' };
  });

  const set = (name: keyof typeof parts) => (text: string) => {
    const next = { ...parts, [name]: text };
    setParts(next);
    const hour24 = (+next.hour % 12) + (next.period === 'pm' ? 12 : 0);
    onChange(next.hour && next.minute && next.period ? String(hour24).padStart(2, '0') + ':' + next.minute : '');
  };

  // Los minutos van de 5 en 5; si el registro tiene otro valor, se conserva como opción.
  const minutes5 = MINUTES.includes(parts.minute) || !parts.minute ? MINUTES : [...MINUTES, parts.minute].sort();
  const name = label.toLowerCase();

  return (
    <div className="field" role="group" aria-label={label}>
      {label}
      <div className="times">
        <Select
          className="min-w-0 flex-1"
          label={'Hora de ' + name}
          placeholder="Hora"
          value={parts.hour}
          options={HOURS}
          onChange={set('hour')}
        />
        <Select
          className="min-w-0 flex-1"
          label={'Minutos de ' + name}
          placeholder="Min"
          value={parts.minute}
          options={minutes5.map((minute) => ({ value: minute, label: minute }))}
          onChange={set('minute')}
        />
        <Segmented
          className="shrink-0"
          label={'a. m. o p. m. de ' + name}
          value={parts.period}
          options={PERIODS}
          onChange={set('period')}
        />
      </div>
    </div>
  );
}

export default function Tempo() {
  const [tab, setTab] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [month, setMonth] = useState('');
  const [person, setPerson] = useState(-1);
  /** Quién hace los cambios (índice de TEAM), o -1 si aún no lo ha indicado. */
  const [author, setAuthor] = useState(-1);
  const [form, setForm] = useState<Draft>(EMPTY);
  /** Veces que se ha abierto el formulario; como `key`, reinicia los selectores de hora en cada apertura. */
  const [opened, setOpened] = useState(0);
  const [formError, setFormError] = useState('');
  const [status, setStatus] = useState(LOADING);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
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
  const headings = ['Integrante', 'Fecha', 'Horario', 'Actividad', 'Tipo', 'Duración', 'Saldo', ''].filter(
    (heading) => heading !== 'Saldo' || tab === TEAM_TAB,
  );
  const changeHeadings = ['Cuándo', 'Quién', 'Cambio', 'Registro'];
  const visibleChanges = changes.filter(
    (change) => person < 0 || change.after?.person === person || change.before?.person === person,
  );

  // Saldo de cada integrante después de cada registro. La API entrega los registros
  // del más reciente al más antiguo, así que se recorren al revés para ir en orden cronológico.
  const balanceAfter = new Map<number, number>();
  const running: number[] = TEAM.map(() => 0);
  for (const entry of [...entries].reverse()) {
    running[entry.person] += (entry.used ? -1 : 1) * minutes(entry);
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

  function openForm(entry?: Entry) {
    setFormError('');
    setOpened((times) => times + 1);
    setForm(
      entry || {
        ...EMPTY,
        used: tab === USED,
        person: Math.max(0, person),
        day: today().startsWith(month) ? today() : month + '-01',
      },
    );
    dialog.current?.showModal();
  }

  /** Mismas reglas que valida la API, para avisar sin esperar al servidor. */
  function validate(draft: Draft) {
    const { person, day, start, end, activity, id, remove } = draft;
    const noAuthor = author < 0 ? 'Indica quién hace el cambio.' : '';
    if (remove) return noAuthor;
    if (!start || !end) return 'Elige la hora de inicio y la de fin.';
    if (start === end) return 'La hora de inicio y la de fin no pueden ser iguales.';
    if (!activity.trim()) return 'Escribe la actividad.';
    if (noAuthor) return noAuthor;
    const taken = entries.some(
      (entry) =>
        entry.id !== id && entry.person === person && entry.day === day && entry.start === start && entry.end === end,
    );
    return taken ? 'Este horario ya está registrado.' : overdraft(entries, draft, id);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const problem = validate(form);
      if (problem) {
        setFormError(problem);
        return;
      }
      const { id, remove, ...data } = form;
      const who = '?author=' + author;
      if (remove) await api(`/api/entries/${id}${who}`, 'DELETE');
      else if (id) await api(`/api/entries/${id}${who}`, 'PUT', data);
      else await api('/api/entries' + who, 'POST', data);
      try {
        localStorage.setItem(AUTHOR_KEY, String(author));
      } catch {
        // Sin acceso a localStorage: no se recuerda el nombre.
      }
      setMonth(form.day!.slice(0, 7));
      // Se conserva el filtro si el registro guardado sigue a la vista; si no, se quita para que aparezca.
      setPerson((current) => (current === form.person ? current : -1));
      await load();
      dialog.current?.close();
      setToast(remove ? 'Registro eliminado' : 'Registro guardado');
      setTimeout(() => setToast(''), 2600);
    } catch (error) {
      setFormError((error instanceof ApiError && error.message) || 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    const csv = [
      ['Integrante', 'Fecha', 'Tipo', 'Inicio', 'Fin', 'Duración', 'Minutos', 'Actividad'],
      ...filtered.map((entry) => [
        TEAM[entry.person][0],
        entry.day,
        kind(entry.used),
        entry.start,
        entry.end,
        duration(minutes(entry)),
        minutes(entry),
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
            <span>
              <Timer size={26} />
            </span>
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
          <div className="actions">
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
            <button className="primary" onClick={() => openForm()}>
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
                Horas extra del equipo
              </b>
              <strong>{pending(230, duration(sum(monthEntries)))}</strong>
              <div className="meta">
                <Users />
                {'3 integrantes '}
                <i /> <ClipboardList />
                {pending(74, count(monthEntries.length))}
                <i /> <Hourglass />
                {pending(118, duration(sum(monthEntries, true)) + ' usadas')}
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
                  {headings.map((heading) => (
                    <th key={heading}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && skeletonRows(headings)}
                {visible.map((entry) => (
                  <tr key={entry.id}>
                    <td>{TEAM[entry.person][0]}</td>
                    <td>{dmy(entry.day)}</td>
                    <td>
                      {clock(entry.start)} – {clock(entry.end)}
                      {entry.end < entry.start ? ' (+1)' : ''}
                    </td>
                    <td>{entry.activity}</td>
                    <td>
                      <span className={entry.used ? 'tag used' : 'tag'}>{kind(entry.used)}</span>
                    </td>
                    <td>
                      <b>{duration(minutes(entry))}</b>
                    </td>
                    {tab === TEAM_TAB && (
                      <td className={balanceAfter.get(entry.id)! < 0 ? 'danger' : ''}>
                        {duration(balanceAfter.get(entry.id)!)}
                      </td>
                    )}
                    <td>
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
              <FileClock />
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
                    {changeHeadings.map((heading) => (
                      <th key={heading}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading && skeletonRows(changeHeadings)}
                  {visibleChanges.map((change) => (
                    <tr key={change.id}>
                      <td>
                        {dmy(change.at.slice(0, 10))} · {clock(change.at.slice(11))}
                      </td>
                      <td>{TEAM[change.author]?.[0] ?? '—'}</td>
                      <td>
                        <span className={'tag ' + change.action}>{ACTIONS[change.action]}</span>
                      </td>
                      <td>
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
                <FileClock />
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
                    : 'Registrar horas'}
            </h2>
            <button type="button" aria-label="Cerrar" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {form.remove ? (
            <p>
              {TEAM[form.person][0]} · {dmy(form.day ?? '')} · {duration(minutes(form))}{' '}
              {form.used ? 'usadas' : 'extra'}
            </p>
          ) : (
            <>
              <div className="field">
                Tipo
                <Segmented
                  className="w-full"
                  label="Tipo"
                  value={form.used}
                  options={KINDS}
                  onChange={(used) => setForm({ ...form, used })}
                />
                <small>{form.used ? 'Se descuentan del saldo.' : 'Se abonan al saldo.'}</small>
              </div>
              <div className="field">
                Integrante
                <Select
                  label="Integrante"
                  value={form.person}
                  options={PEOPLE}
                  onChange={(person) => setForm({ ...form, person })}
                />
              </div>
              <div className="field">
                Fecha
                <DatePicker
                  label="Fecha"
                  value={form.day ?? today()}
                  today={today()}
                  onChange={(day) => setForm({ ...form, day })}
                />
              </div>
              <TimeField
                key={'start' + opened}
                label="Inicio"
                value={form.start}
                onChange={(start) => setForm((draft) => ({ ...draft, start }))}
              />
              <TimeField
                key={'end' + opened}
                label="Fin"
                value={form.end}
                onChange={(end) => setForm((draft) => ({ ...draft, end }))}
              />
              <b className="summary">
                <Clock3 />
                {duration(minutes(form))}
                {form.used && ' de ' + duration(Math.max(0, balance(entries, form.person, form.id))) + ' disponibles'}
                {form.end && form.end < form.start ? ' · Termina al día siguiente' : ''}
              </b>
              <label>
                Actividad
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
            />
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

      {toast && (
        <div role="status" className="toast">
          <Check />
          {toast}
        </div>
      )}
    </>
  );
}
