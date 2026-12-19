import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { es } from 'date-fns/locale';

export const RANGO = { desde: '2026-12-21', hasta: '2027-02-28' } as const;

export const BLOQUES = ['manana', 'tarde', 'noche'] as const;
export const TIPOS = ['juegos', 'pool'] as const;
export const RESPUESTAS = ['voy', 'tal_vez', 'no'] as const;

export type Bloque = (typeof BLOQUES)[number];
export type TipoJunta = (typeof TIPOS)[number];
export type Respuesta = (typeof RESPUESTAS)[number];

export const NOMBRE_BLOQUE: Record<Bloque, string> = { manana: 'Mañana', tarde: 'Tarde', noche: 'Noche' };
export const NOMBRE_TIPO: Record<TipoJunta, string> = { juegos: 'Juegos de mesa', pool: 'Pool' };
export const NOMBRE_RESPUESTA: Record<Respuesta, string> = { voy: 'Voy', tal_vez: 'Tal vez', no: 'No puedo' };

export const LARGO_MAXIMO = { nombre: 30, lugar: 80, nota: 200 } as const;

export type Momento = { fecha: string; bloque: Bloque };
export type ClaveMomento = `${string}|${Bloque}`;
export type Persona = { id: string; nombre: string };

export type Junta = Momento & {
  id: string;
  tipo: TipoJunta;
  hora: string;
  lugar: string;
  nota: string | null;
  creadaPor: string | null;
  respuestas: Record<string, Respuesta>;
};

export type DatosJunta = Pick<Junta, 'tipo' | 'fecha' | 'bloque' | 'hora' | 'lugar' | 'nota'>;

export type EstadoJuntas = {
  hoy: string;
  personas: Persona[];
  disponibilidad: Record<string, ClaveMomento[]>;
  juntas: Junta[];
};

export const clave = ({ fecha, bloque }: Momento): ClaveMomento => `${fecha}|${bloque}`;

export function momentoDe(claveMomento: ClaveMomento): Momento {
  const [fecha, bloque] = claveMomento.split('|') as [string, Bloque];
  return { fecha, bloque };
}

export const hoySantiago = () => formatInTimeZone(new Date(), 'America/Santiago', 'yyyy-MM-dd');

export const fechaLarga = (fecha: string) => format(parseISO(fecha), "EEEE d 'de' MMMM", { locale: es });

export function errorDeFecha(fecha: string, hoy: string): string | null {
  if (fecha < RANGO.desde || fecha > RANGO.hasta) return 'Esa fecha está fuera del calendario';
  if (fecha < hoy) return 'Ese día ya pasó';
  return null;
}

export const SEMANAS: string[][] = Array.from(
  { length: (differenceInCalendarDays(parseISO(RANGO.hasta), parseISO(RANGO.desde)) + 1) / 7 },
  (_, semana) =>
    Array.from({ length: 7 }, (_, dia) =>
      format(addDays(parseISO(RANGO.desde), semana * 7 + dia), 'yyyy-MM-dd')),
);

export function mejoresMomentos({ hoy, disponibilidad }: EstadoJuntas, cuantos: number) {
  const conteo = new Map<ClaveMomento, number>();
  for (const claves of Object.values(disponibilidad)) {
    for (const c of claves) conteo.set(c, (conteo.get(c) ?? 0) + 1);
  }
  return [...conteo]
    .map(([c, personas]) => ({ ...momentoDe(c), personas }))
    .filter((m) => m.fecha >= hoy)
    .sort((a, b) =>
      b.personas - a.personas ||
      a.fecha.localeCompare(b.fecha) ||
      BLOQUES.indexOf(a.bloque) - BLOQUES.indexOf(b.bloque))
    .slice(0, cuantos);
}
