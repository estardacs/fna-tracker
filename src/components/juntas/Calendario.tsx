'use client';

import { Check, ChevronLeft, ChevronRight, Moon, Sun, Sunset, type LucideIcon } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { BLOQUES, NOMBRE_BLOQUE, SEMANAS, clave, fechaLarga, type Bloque, type ClaveMomento, type Momento } from '@/lib/juntas-types';
import { cn } from '@/lib/utils';
import { estilos } from './estilos';

const ICONOS: Record<Bloque, LucideIcon> = { manana: Sun, tarde: Sunset, noche: Moon };

const corta = (fecha: string) => format(parseISO(fecha), 'd MMM', { locale: es });

function colorDelGrupo(cuantos: number, total: number) {
  const proporcion = cuantos / Math.max(total, 1);
  if (cuantos === 0) return 'bg-gray-950 border-gray-800 text-gray-500';
  if (proporcion <= 0.25) return 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300';
  if (proporcion <= 0.5) return 'bg-emerald-500/25 border-emerald-500/30 text-emerald-200';
  if (proporcion <= 0.75) return 'bg-emerald-600/50 border-emerald-500/50 text-white';
  return 'bg-emerald-700 border-emerald-400 text-white';
}

type Props = {
  hoy: string;
  semana: number;
  onSemana: (semana: number) => void;
} & (
  | { modo: 'mio'; mios: Set<ClaveMomento>; onCambiar: (marcar: Momento[], desmarcar: Momento[]) => void }
  | { modo: 'grupo'; conteo: Map<ClaveMomento, number>; total: number; onAbrir: (momento: Momento) => void }
);

export default function Calendario(props: Props) {
  const { hoy, semana, onSemana } = props;
  const dias = SEMANAS[semana];
  const editables = dias.filter((fecha) => fecha >= hoy);

  const marcarTodos = (fechas: string[], bloques: readonly Bloque[]) => {
    if (props.modo !== 'mio') return;
    const { mios, onCambiar } = props;
    onCambiar(
      fechas.flatMap((fecha) => bloques.map((bloque) => ({ fecha, bloque }))).filter((m) => !mios.has(clave(m))),
      [],
    );
  };

  const limpiar = () => {
    if (props.modo !== 'mio') return;
    const { mios, onCambiar } = props;
    onCambiar([], editables
      .flatMap((fecha) => BLOQUES.map((bloque) => ({ fecha, bloque })))
      .filter((m) => mios.has(clave(m))));
  };

  const dibujarBloque = (fecha: string, bloque: Bloque) => {
    const momento = { fecha, bloque };
    const pasado = fecha < hoy;
    const Icono = ICONOS[bloque];
    const etiqueta = `${fechaLarga(fecha)}, ${NOMBRE_BLOQUE[bloque].toLowerCase()}`;
    const base = cn(
      'min-h-12 flex-1 min-w-0 rounded-lg border px-1 text-xs font-medium transition-colors flex items-center justify-center gap-1',
      pasado ? 'cursor-not-allowed' : 'cursor-pointer',
      estilos.foco,
    );

    if (props.modo === 'mio') {
      const { mios, onCambiar } = props;
      const marcado = mios.has(clave(momento));
      const IconoEstado = marcado ? Check : Icono;
      return (
        <button
          key={bloque}
          type="button"
          disabled={pasado}
          aria-pressed={marcado}
          aria-label={etiqueta}
          onClick={() => (marcado ? onCambiar([], [momento]) : onCambiar([momento], []))}
          className={cn(base, marcado
            ? 'bg-emerald-700 border-emerald-400 text-white'
            : 'bg-gray-950 border-gray-800 text-gray-400 hover:border-gray-600')}
        >
          <IconoEstado className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {NOMBRE_BLOQUE[bloque]}
        </button>
      );
    }

    const cuantos = props.conteo.get(clave(momento)) ?? 0;
    const { onAbrir, total } = props;
    return (
      <button
        key={bloque}
        type="button"
        disabled={pasado}
        aria-label={`${etiqueta}: ${cuantos === 1 ? 'puede 1 persona' : `pueden ${cuantos} personas`}`}
        onClick={() => onAbrir(momento)}
        className={cn(base, colorDelGrupo(cuantos, total))}
      >
        <Icono className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden min-[360px]:inline md:hidden xl:inline">{NOMBRE_BLOQUE[bloque]}</span>
        <span className="font-mono font-bold">{cuantos}</span>
      </button>
    );
  };

  const flecha = cn(estilos.botonSecundario, 'w-11 px-0');

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <button type="button" aria-label="Semana anterior" disabled={semana === 0} onClick={() => onSemana(semana - 1)} className={flecha}>
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <p aria-live="polite" className="text-center">
          <span className="block font-bold text-gray-100">{corta(dias[0])} – {corta(dias[6])}</span>
          <span className="block text-xs text-gray-500">Semana {semana + 1} de {SEMANAS.length}</span>
        </p>
        <button type="button" aria-label="Semana siguiente" disabled={semana === SEMANAS.length - 1} onClick={() => onSemana(semana + 1)} className={flecha}>
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {props.modo === 'mio' && (
        <div className="grid grid-cols-3 md:flex gap-2 mb-3">
          {([
            ['Todas las noches', () => marcarTodos(editables, ['noche'])],
            ['Fin de semana', () => marcarTodos(editables.filter((fecha) => dias.indexOf(fecha) >= 5), BLOQUES)],
            ['Limpiar', limpiar],
          ] as const).map(([texto, accion]) => (
            <button
              key={texto}
              type="button"
              disabled={editables.length === 0}
              onClick={accion}
              className={cn(estilos.botonSecundario, 'px-2 text-xs md:px-4')}
            >
              {texto}
            </button>
          ))}
        </div>
      )}

      <ul className="grid gap-2 md:grid-cols-7 md:gap-3">
        {dias.map((fecha) => (
          <li
            key={fecha}
            className={cn(
              estilos.tarjeta,
              'p-2 flex items-center gap-2 md:flex-col md:items-stretch',
              fecha < hoy && 'opacity-40',
              fecha === hoy && 'border-emerald-500/50',
            )}
          >
            <p className="w-12 shrink-0 text-center md:w-auto">
              <span className="block text-xs font-medium uppercase text-gray-500">
                {fecha === hoy ? 'Hoy' : format(parseISO(fecha), 'EEE', { locale: es })}
              </span>
              <span className="block text-lg font-bold leading-tight">{format(parseISO(fecha), 'd')}</span>
            </p>
            <div className="flex flex-1 min-w-0 gap-1.5 md:flex-col">
              {BLOQUES.map((bloque) => dibujarBloque(fecha, bloque))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
