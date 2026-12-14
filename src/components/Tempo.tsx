import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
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
import { TEAM, balance, clock, duration, minutes, overdraft, type Entry } from '../lib/team';

type Draft = Omit<Entry, 'id' | 'day'> & { id?: number; day?: string; remove?: boolean };
type Field = 'person' | 'day' | 'activity';

const MONTHS = 'Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre'.split(' ');
const EMPTY: Draft = { person: 0, start: '', end: '', activity: '', used: false };
const TABS = ['Resumen', 'Registros', 'Horas usadas', 'Equipo'];
const TAB_ICONS = [LayoutDashboard, ClipboardList, Hourglass, Users];
const TITLES = ['Horas extra', 'Registros', 'Horas usadas', 'Equipo de Marketing'];
/** Índice de la pestaña «Horas usadas». */
const USED = 2;
const OFFLINE = 'No se pudo conectar con la base de datos.';

/** Minutos de las horas extra de la lista, o de las horas usadas si `used` es true. */
const sum = (list: Entry[], used = false) =>
  list.reduce((total, entry) => total + (entry.used === used ? minutes(entry) : 0), 0);
const count = (n: number) => n + (n === 1 ? ' registro' : ' registros');
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Merida' }).format(new Date());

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

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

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

  const part = (name: keyof typeof parts, title: string) => ({
    required: true,
    'aria-label': title + ' de ' + label.toLowerCase(),
    value: parts[name],
    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
      const next = { ...parts, [name]: event.target.value };
      setParts(next);
      const hour24 = (+next.hour % 12) + (next.period === 'pm' ? 12 : 0);
      onChange(
        next.hour && next.minute && next.period ? String(hour24).padStart(2, '0') + ':' + next.minute : '',
      );
    },
  });

  // Los minutos van de 5 en 5; si el registro tiene otro valor, se conserva como opción.
  const minuteOptions = MINUTES.includes(parts.minute) || !parts.minute ? MINUTES : [...MINUTES, parts.minute].sort();

  return (
    <div className="field" role="group" aria-label={label}>
      {label}
      <div className="times">
        <select {...part('hour', 'Hora')}>
          <option value="">Hora</option>
          {HOURS.map((hour) => (
            <option key={hour}>{hour}</option>
          ))}
        </select>
        <select {...part('minute', 'Minutos')}>
          <option value="">Min</option>
          {minuteOptions.map((minute) => (
            <option key={minute}>{minute}</option>
          ))}
        </select>
        <select {...part('period', 'a. m. o p. m.')}>
          <option value="">am/pm</option>
          <option value="am">a. m.</option>
          <option value="pm">p. m.</option>
        </select>
      </div>
    </div>
  );
}

export default function Tempo() {
  const [tab, setTab] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [month, setMonth] = useState('');
  const [person, setPerson] = useState(-1);
  const [form, setForm] = useState<Draft>(EMPTY);
  /** Veces que se ha abierto el formulario; como `key`, reinicia los selectores de hora en cada apertura. */
  const [opened, setOpened] = useState(0);
  const [formError, setFormError] = useState('');
  const [status, setStatus] = useState('Cargando…');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  async function load() {
    try {
      setEntries(await api<Entry[]>('/api/entries'));
      setStatus('');
    } catch {
      setStatus(OFFLINE);
    }
  }

  useEffect(() => {
    setMonth(today().slice(0, 7));
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);

  const [year, monthNumber] = month.split('-').map(Number);

  function shiftMonth(delta: number) {
    setMonth(new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7));
  }

  const monthEntries = entries.filter((entry) => entry.day.startsWith(month));
  const filtered = monthEntries.filter(
    (entry) => (person < 0 || person === entry.person) && (tab !== USED || entry.used),
  );
  const visible = tab === 0 ? filtered.slice(0, 5) : filtered;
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
    if (remove) return '';
    if (!activity.trim() || start === end) return 'Revisa la actividad y las horas de inicio y fin.';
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
      if (remove) await api(`/api/entries/${id}`, 'DELETE');
      else if (id) await api(`/api/entries/${id}`, 'PUT', data);
      else await api('/api/entries', 'POST', data);
      setMonth(form.day!.slice(0, 7));
      setPerson(-1);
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
        entry.used ? 'Usadas' : 'Extra',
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
    link.download = (tab === USED ? 'Horas-usadas-' : 'Horas-') + month + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const field = (name: Field) => ({
    required: true,
    value: form[name] ?? '',
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [name]: name === 'person' ? +event.target.value : event.target.value }),
  });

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

      <main className="wrap">
        <div className="heading">
          <h1>{TITLES[tab]}</h1>
          <div className="actions">
            <div className="month">
              <button aria-label="Mes anterior" onClick={() => shiftMonth(-1)}>
                <ChevronLeft />
              </button>
              <label>
                <CalendarDays />
                {month && MONTHS[monthNumber - 1] + ' ' + year}
                <input
                  aria-label="Seleccionar mes"
                  type="month"
                  value={month}
                  onClick={(event) => event.currentTarget.showPicker?.()}
                  onChange={(event) => {
                    if (event.target.value) setMonth(event.target.value);
                  }}
                />
              </label>
              <button aria-label="Mes siguiente" onClick={() => shiftMonth(1)}>
                <ChevronRight />
              </button>
            </div>
            <button className="primary" onClick={() => openForm()}>
              <Plus />
              {tab === USED ? 'Usar horas' : 'Registrar horas'}
            </button>
          </div>
        </div>

        {status && (
          <p role="status">
            {status} {status.startsWith('No') && <button onClick={load}>Reintentar</button>}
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
              <strong>{status ? '—' : duration(sum(monthEntries))}</strong>
              <div className="meta">
                <Users />
                {'3 integrantes '}
                <i /> <ClipboardList />
                {count(monthEntries.length)}
                <i /> <Hourglass />
                {duration(sum(monthEntries, true))} usadas
              </div>
            </div>
          </section>
        )}

        {(tab === 0 || tab === 3) && (
          <div className="cards">
            {TEAM.map(([name, role, initials], index) => {
              const available = balance(entries, index);
              return (
                <button
                  key={name}
                  className={'card c' + index}
                  onClick={() => {
                    setPerson(index);
                    setTab(1);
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
                    <strong className={available < 0 ? 'danger' : ''}>{status ? '—' : duration(available)}</strong>
                    <small>disponibles</small>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {tab !== 3 && (
          <section className="panel">
            <div className="tools">
              <h2>{tab === 0 ? 'Registros recientes' : 'Historial mensual'}</h2>
              <div className="actions">
                <label className="filter">
                  <Users />
                  <select
                    aria-label="Filtrar por integrante"
                    value={person}
                    onChange={(event) => setPerson(+event.target.value)}
                  >
                    <option value={-1}>Todo el equipo</option>
                    {TEAM.map(([name], index) => (
                      <option key={name} value={index}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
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
                    {['Integrante', 'Fecha', 'Horario', 'Actividad', 'Tipo', 'Duración', ''].map((heading) => (
                      <th key={heading}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((entry) => (
                    <tr key={entry.id}>
                      <td>{TEAM[entry.person][0]}</td>
                      <td>{entry.day.split('-').reverse().join('/')}</td>
                      <td>
                        {clock(entry.start)} – {clock(entry.end)}
                        {entry.end < entry.start ? ' (+1)' : ''}
                      </td>
                      <td>{entry.activity}</td>
                      <td>
                        <span className={entry.used ? 'tag used' : 'tag'}>{entry.used ? 'Usadas' : 'Extra'}</span>
                      </td>
                      <td>
                        <b>{duration(minutes(entry))}</b>
                      </td>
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
                <b>{tab === USED ? 'Sin horas usadas este mes' : 'Sin registros este mes'}</b>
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
        )}

        <p style={{ color: '#626579', fontSize: 14 }}>
          Los registros se guardan en la base de datos del equipo. Exporta un CSV para conservar una copia.
        </p>
      </main>

      <dialog ref={dialog} aria-labelledby="title">
        <form onSubmit={save}>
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
              {TEAM[form.person][0]} · {form.day} · {duration(minutes(form))} {form.used ? 'usadas' : 'extra'}
            </p>
          ) : (
            <>
              <label>
                Tipo
                <select
                  value={Number(form.used)}
                  onChange={(event) => setForm({ ...form, used: event.target.value === '1' })}
                >
                  <option value={0}>Horas extra (se abonan)</option>
                  <option value={1}>Horas usadas (se descuentan)</option>
                </select>
              </label>
              <label>
                Integrante
                <select {...field('person')}>
                  {TEAM.map(([name], index) => (
                    <option key={index} value={index}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Fecha
                <input type="date" {...field('day')} />
              </label>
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
                  {...field('activity')}
                />
              </label>
            </>
          )}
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
