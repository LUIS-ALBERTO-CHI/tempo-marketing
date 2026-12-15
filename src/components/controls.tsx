// Controles del formulario y de los filtros, montados sobre los componentes de shadcn/ui (src/components/ui).
// Aquí solo se adaptan a los datos de la app: opciones { value, label }, fechas 'YYYY-MM-DD' y meses 'YYYY-MM'.
import { useState, type ReactNode } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { es } from 'react-day-picker/locale';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select as SelectRoot, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export const MONTHS = 'Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre'.split(' ');
const SHORT_DATE = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const FULL_DATE = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full' });
const DAY_MONTH = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' });

// El calendario trabaja con objetos Date en hora local; la app, con textos 'YYYY-MM-DD'.
function toDate(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}
const toDay = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');

/** Alto y tipografía de los campos del formulario: shadcn los trae compactos (32 px), poco cómodos en el celular. */
const FIELD = 'w-full bg-white px-3 text-base font-normal';

export interface Option<T> {
  value: T;
  label: string;
}

/** Lista desplegable. */
export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder,
  icon,
  className,
  errorId,
}: {
  /** Nombre accesible; el texto visible del campo lo pone quien usa el componente. */
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  /** Texto cuando `value` no coincide con ninguna opción. */
  placeholder?: string;
  icon?: ReactNode;
  className?: string;
  /** Si el campo tiene un error, el id del elemento con el aviso: marca el campo en rojo y lo enlaza con él. */
  errorId?: string;
}) {
  const known = options.some((option) => option.value === value);
  return (
    <SelectRoot
      items={options}
      value={known ? value : null}
      onValueChange={(next) => next !== null && onChange(next as T)}
    >
      <SelectTrigger
        aria-label={label}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        className={cn(FIELD, 'data-[size=default]:h-11', className)}
      >
        {icon}
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className="max-h-72 p-1 [scrollbar-width:thin]">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="py-2.5 pl-2.5 text-[15px]">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}

/** Dos o tres opciones a la vista, como botones contiguos. Siempre queda una elegida: no se puede desmarcar. */
export function Segmented<T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  // El grupo de shadcn identifica cada botón con un texto; se usa su posición para admitir cualquier tipo de valor.
  const selected = options.findIndex((option) => option.value === value);
  return (
    <ToggleGroup
      aria-label={label}
      variant="outline"
      spacing={0}
      className={className}
      value={selected < 0 ? [] : [String(selected)]}
      onValueChange={(next) => next.length > 0 && onChange(options[+next[0]].value)}
    >
      {options.map((option, index) => (
        <ToggleGroupItem
          key={index}
          value={String(index)}
          className="h-11 flex-1 bg-white px-3.5 text-[15px] font-normal aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-accent-foreground"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Campo de fecha que abre un calendario. */
export function DatePicker({
  label,
  value,
  today,
  onChange,
  errorId,
}: {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  /** YYYY-MM-DD; se marca en el calendario y es el destino del botón «Hoy». */
  today: string;
  onChange: (day: string) => void;
  /** Igual que en Select. */
  errorId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => toDate(value));

  function pick(day: string) {
    onChange(day);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(toDate(value));
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            aria-label={label + ': ' + FULL_DATE.format(toDate(value))}
            aria-invalid={errorId ? true : undefined}
            aria-describedby={errorId}
            className={cn(FIELD, 'h-11 justify-start gap-2.5 border-input')}
          />
        }
      >
        <CalendarDays className="text-muted-foreground" />
        {SHORT_DATE.format(toDate(value))}
      </PopoverTrigger>
      {/* initialFocus={false}: el foco lo toma el día elegido (autoFocus del calendario), no la flecha de mes. */}
      <PopoverContent align="start" initialFocus={false} className="w-auto gap-1 p-2">
        <Calendar
          autoFocus
          mode="single"
          required
          locale={es}
          weekStartsOn={0}
          selected={toDate(value)}
          onSelect={(date) => pick(toDay(date))}
          month={month}
          onMonthChange={setMonth}
          today={toDate(today)}
          className="p-1 [--cell-size:--spacing(9)]"
        />
        <Button variant="outline" className="h-9 font-semibold" onClick={() => pick(today)}>
          Hoy
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** Campo para varias fechas: abre un calendario donde cada toque marca o desmarca un día. */
export function DatesPicker({
  label,
  value,
  month: startMonth,
  today,
  available,
  max,
  onChange,
  errorId,
}: {
  label: string;
  /** Fechas YYYY-MM-DD, en orden. */
  value: string[];
  /** YYYY-MM-DD; el calendario abre en su mes si aún no hay fechas elegidas. */
  month: string;
  /** YYYY-MM-DD; se marca en el calendario. */
  today: string;
  /** Qué días se pueden elegir; los demás aparecen apagados. */
  available: (day: string) => boolean;
  /** Cuántas fechas se pueden elegir como máximo. */
  max: number;
  onChange: (days: string[]) => void;
  /** Igual que en Select. */
  errorId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => toDate(startMonth));
  const dates = value.map(toDate);
  const list = dates.map((date) => DAY_MONTH.format(date)).join(', ');
  const text = value.length === 1 ? SHORT_DATE.format(dates[0]) : value.length + ' días: ' + list;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(toDate(value[0] ?? startMonth));
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            aria-label={label + ': ' + (value.length ? text : 'ninguna elegida')}
            aria-invalid={errorId ? true : undefined}
            aria-describedby={errorId}
            className={cn(FIELD, 'h-11 justify-start gap-2.5 border-input')}
          />
        }
      >
        <CalendarDays className="text-muted-foreground" />
        {value.length ? <span className="truncate">{text}</span> : <span className="text-muted-foreground">Elige los días</span>}
      </PopoverTrigger>
      <PopoverContent align="start" initialFocus={false} className="w-auto gap-1 p-2">
        <Calendar
          autoFocus
          mode="multiple"
          max={max}
          locale={es}
          weekStartsOn={0}
          selected={dates}
          onSelect={(next) => onChange((next ?? []).map(toDay).sort())}
          disabled={(date) => !available(toDay(date))}
          month={month}
          onMonthChange={setMonth}
          today={toDate(today)}
          className="p-1 [--cell-size:--spacing(9)]"
        />
        <Button className="h-9 font-semibold" onClick={() => setOpen(false)}>
          Listo
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** Campo para escribir un número entero, con su unidad a la derecha («34 h»). Vacío vale 0. */
export function NumberField({
  label,
  value,
  max,
  unit,
  onChange,
  className,
  errorId,
}: {
  label: string;
  value: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
  className?: string;
  /** Igual que en Select. */
  errorId?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Input
        // Teclado numérico en el celular; el texto se limpia aquí porque type="number" acepta «e», «-» y decimales.
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        placeholder="0"
        value={value || ''}
        onChange={(event) => onChange(Math.min(max, +event.target.value.replace(/\D/g, '') || 0))}
        className="h-11 bg-white px-3 pr-9 text-base md:text-base"
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground" aria-hidden="true">
        {unit}
      </span>
    </div>
  );
}

/** Botón con el mes elegido que abre una cuadrícula de meses, con flechas para cambiar de año. */
export function MonthPicker({
  value,
  today,
  onChange,
}: {
  /** YYYY-MM; vacío mientras la app aún no sabe en qué mes está. */
  value: string;
  /** YYYY-MM del mes actual, que se marca en la cuadrícula. */
  today: string;
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const name = value ? MONTHS[+value.slice(5) - 1] + ' ' + value.slice(0, 4) : '';

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(+value.slice(0, 4));
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            aria-label={'Mes: ' + name}
            className="h-10 min-w-37 flex-1 gap-2 px-3 text-sm font-semibold max-sm:min-w-0 max-sm:px-1"
          />
        }
      >
        <CalendarDays className="max-sm:hidden" />
        {name}
      </PopoverTrigger>
      <PopoverContent className="w-64 gap-2 p-3">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon-lg" aria-label="Año anterior" onClick={() => setYear(year - 1)}>
            <ChevronLeft />
          </Button>
          <span className="text-sm font-semibold" aria-live="polite">
            {year}
          </span>
          <Button variant="ghost" size="icon-lg" aria-label="Año siguiente" onClick={() => setYear(year + 1)}>
            <ChevronRight />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {MONTHS.map((monthName, index) => {
            const month = year + '-' + String(index + 1).padStart(2, '0');
            const chosen = month === value;
            return (
              <Button
                key={monthName}
                variant={chosen ? 'default' : 'ghost'}
                aria-label={monthName + ' ' + year}
                aria-pressed={chosen}
                aria-current={month === today ? 'date' : undefined}
                className={cn('h-10', month === today && !chosen && 'bg-muted')}
                onClick={() => {
                  onChange(month);
                  setOpen(false);
                }}
              >
                {monthName.slice(0, 3)}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
