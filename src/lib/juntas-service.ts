import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  BLOQUES, LARGO_MAXIMO, RESPUESTAS, TIPOS, clave, errorDeFecha, hoySantiago,
  type Bloque, type ClaveMomento, type EstadoJuntas, type Momento, type Persona, type Respuesta,
  type TipoJunta,
} from '@/lib/juntas-types';

const MAX_PERSONAS = 40;
const MAX_JUNTAS_FUTURAS = 30;
const MOMENTOS_POR_SEMANA = 7 * BLOQUES.length;
const FILAS_POR_PAGINA = 1000;
const NOMBRE_REPETIDO = '23505';

export class ErrorJuntas extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const texto = (campo: string, maximo: number) =>
  z.string(`Falta ${campo}`)
    .transform((valor) => valor.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(1, `Falta ${campo}`).max(maximo, `Máximo ${maximo} caracteres en ${campo}`));

const fecha = z.iso.date('Fecha inválida').superRefine((valor, ctx) => {
  const error = errorDeFecha(valor, hoySantiago());
  if (error) ctx.addIssue({ code: 'custom', message: error });
});

const momento = z.object({ fecha, bloque: z.enum(BLOQUES, 'Bloque inválido') });
const id = z.uuid('Identificador inválido');

const esquemaPersona = z.object({ nombre: texto('tu nombre', LARGO_MAXIMO.nombre) });

const esquemaDisponibilidad = z.object({
  marcar: z.array(momento).max(MOMENTOS_POR_SEMANA, 'Demasiados bloques de una vez'),
  desmarcar: z.array(momento).max(MOMENTOS_POR_SEMANA, 'Demasiados bloques de una vez'),
});

const esquemaJunta = momento.extend({
  tipo: z.enum(TIPOS, 'Elige juegos de mesa o pool'),
  hora: z.string('Falta la hora').regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida'),
  lugar: texto('el lugar', LARGO_MAXIMO.lugar),
  nota: z.string().trim().max(LARGO_MAXIMO.nota, `Máximo ${LARGO_MAXIMO.nota} caracteres en la nota`)
    .nullish().transform((valor) => valor || null),
});

const esquemaAsistencia = z.object({ respuesta: z.enum(RESPUESTAS, 'Respuesta inválida') });

const hashDe = (token: string) => createHash('sha256').update(token).digest('hex');

async function leerTodo<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (;;) {
    const { data, error } = await pagina(filas.length, filas.length + FILAS_POR_PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < FILAS_POR_PAGINA) return filas;
  }
}

export async function leerEstado(): Promise<EstadoJuntas> {
  const hoy = hoySantiago();

  const [personas, libres, eventos, asistencia] = await Promise.all([
    leerTodo<Persona>((desde, hasta) =>
      supabaseAdmin.from('juntas_personas').select('id, nombre').order('nombre').order('id').range(desde, hasta)),
    leerTodo<Momento & { persona_id: string }>((desde, hasta) =>
      supabaseAdmin.from('juntas_disponibilidad').select('persona_id, fecha, bloque')
        .order('persona_id').order('fecha').order('bloque').range(desde, hasta)),
    leerTodo<{
      id: string; tipo: TipoJunta; fecha: string; bloque: Bloque; hora: string;
      lugar: string; nota: string | null; creada_por: string | null;
    }>((desde, hasta) =>
      supabaseAdmin.from('juntas_eventos').select('id, tipo, fecha, bloque, hora, lugar, nota, creada_por')
        .gte('fecha', hoy).order('fecha').order('hora').order('id').range(desde, hasta)),
    leerTodo<{ evento_id: string; persona_id: string; respuesta: Respuesta }>((desde, hasta) =>
      supabaseAdmin.from('juntas_asistencia').select('evento_id, persona_id, respuesta')
        .order('evento_id').order('persona_id').range(desde, hasta)),
  ]);

  const disponibilidad: Record<string, ClaveMomento[]> = {};
  for (const fila of libres) (disponibilidad[fila.persona_id] ??= []).push(clave(fila));

  const respuestas: Record<string, Record<string, Respuesta>> = {};
  for (const fila of asistencia) (respuestas[fila.evento_id] ??= {})[fila.persona_id] = fila.respuesta;

  return {
    hoy,
    personas,
    disponibilidad,
    juntas: eventos.map(({ creada_por, hora, ...evento }) => ({
      ...evento,
      hora: hora.slice(0, 5),
      creadaPor: creada_por,
      respuestas: respuestas[evento.id] ?? {},
    })),
  };
}

export async function autenticar(token: string | null): Promise<string> {
  const personaId = id.safeParse(token?.split('.')[0]);
  if (token && personaId.success) {
    const { data, error } = await supabaseAdmin
      .from('juntas_personas').select('token_hash').eq('id', personaId.data).maybeSingle();
    if (error) throw new Error(error.message);
    if (data && timingSafeEqual(Buffer.from(data.token_hash), Buffer.from(hashDe(token)))) {
      return personaId.data;
    }
  }
  throw new ErrorJuntas(401, 'No pudimos reconocerte. Vuelve a poner tu nombre');
}

// shortcut: los topes se cuentan antes de insertar, así que dos altas simultáneas pueden
// pasarse por una; moverlos a la base si alguna vez importa el número exacto.
export async function crearPersona(cuerpo: unknown): Promise<{ persona: Persona; token: string }> {
  const { nombre } = esquemaPersona.parse(cuerpo);

  const { count, error: errorConteo } = await supabaseAdmin
    .from('juntas_personas').select('id', { count: 'exact', head: true });
  if (errorConteo) throw new Error(errorConteo.message);
  if ((count ?? 0) >= MAX_PERSONAS) throw new ErrorJuntas(409, `Ya somos ${MAX_PERSONAS}, no cabe nadie más`);

  const persona = { id: randomUUID(), nombre };
  const token = `${persona.id}.${randomBytes(32).toString('base64url')}`;
  const { error } = await supabaseAdmin
    .from('juntas_personas').insert({ ...persona, token_hash: hashDe(token) });
  if (error?.code === NOMBRE_REPETIDO) {
    throw new ErrorJuntas(409, 'Ese nombre ya está. Prueba con la inicial de tu apellido');
  }
  if (error) throw new Error(error.message);

  return { persona, token };
}

export async function borrarPersona(personaId: string) {
  const { error } = await supabaseAdmin.from('juntas_personas').delete().eq('id', id.parse(personaId));
  if (error) throw new Error(error.message);
}

export async function guardarDisponibilidad(idRecibido: string, cuerpo: unknown) {
  const personaId = id.parse(idRecibido);
  const { marcar, desmarcar } = esquemaDisponibilidad.parse(cuerpo);

  if (marcar.length > 0) {
    const { error } = await supabaseAdmin.from('juntas_disponibilidad').upsert(
      marcar.map((m) => ({ persona_id: personaId, ...m })),
      { onConflict: 'persona_id,fecha,bloque', ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  }

  if (desmarcar.length > 0) {
    const { error } = await supabaseAdmin.from('juntas_disponibilidad').delete()
      .eq('persona_id', personaId)
      .or(desmarcar.map((m) => `and(fecha.eq.${m.fecha},bloque.eq.${m.bloque})`).join(','));
    if (error) throw new Error(error.message);
  }
}

export async function crearJunta(personaId: string, cuerpo: unknown): Promise<{ id: string }> {
  const datos = esquemaJunta.parse(cuerpo);

  const { count, error: errorConteo } = await supabaseAdmin
    .from('juntas_eventos').select('id', { count: 'exact', head: true }).gte('fecha', hoySantiago());
  if (errorConteo) throw new Error(errorConteo.message);
  if ((count ?? 0) >= MAX_JUNTAS_FUTURAS) {
    throw new ErrorJuntas(409, `Ya hay ${MAX_JUNTAS_FUTURAS} juntas propuestas. Cancela alguna primero`);
  }

  const { data, error } = await supabaseAdmin
    .from('juntas_eventos').insert({ ...datos, creada_por: personaId }).select('id').single();
  if (error) throw new Error(error.message);
  return { id: data.id };
}

export async function editarJunta(personaId: string, juntaId: string, cuerpo: unknown) {
  const { data, error } = await supabaseAdmin
    .from('juntas_eventos').update(esquemaJunta.parse(cuerpo))
    .eq('id', id.parse(juntaId)).eq('creada_por', personaId).select('id');
  if (error) throw new Error(error.message);
  if (data.length === 0) throw new ErrorJuntas(403, 'Solo quien creó la junta puede editarla');
}

export async function borrarJuntaComoAdmin(juntaId: string) {
  const { error } = await supabaseAdmin.from('juntas_eventos').delete().eq('id', id.parse(juntaId));
  if (error) throw new Error(error.message);
}

export async function cancelarJunta(personaId: string, juntaId: string) {
  const { data, error } = await supabaseAdmin
    .from('juntas_eventos').delete()
    .eq('id', id.parse(juntaId)).eq('creada_por', personaId).select('id');
  if (error) throw new Error(error.message);
  if (data.length === 0) throw new ErrorJuntas(403, 'Solo quien creó la junta puede cancelarla');
}

export async function borrarRespuesta(juntaId: string, personaId: string) {
  const { error } = await supabaseAdmin.from('juntas_asistencia').delete()
    .eq('evento_id', id.parse(juntaId)).eq('persona_id', id.parse(personaId));
  if (error) throw new Error(error.message);
}

export async function responderJunta(personaId: string, juntaId: string, cuerpo: unknown) {
  const { respuesta } = esquemaAsistencia.parse(cuerpo);

  const { data: junta, error: errorJunta } = await supabaseAdmin
    .from('juntas_eventos').select('id').eq('id', id.parse(juntaId)).gte('fecha', hoySantiago()).maybeSingle();
  if (errorJunta) throw new Error(errorJunta.message);
  if (!junta) throw new ErrorJuntas(404, 'Esa junta ya no está');

  const { error } = await supabaseAdmin
    .from('juntas_asistencia').upsert({ evento_id: junta.id, persona_id: personaId, respuesta });
  if (error) throw new Error(error.message);
}
