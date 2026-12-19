import { createHash } from 'node:crypto';
import { config } from 'dotenv';
import { RANGO, errorDeFecha, mejoresMomentos, type EstadoJuntas } from '../src/lib/juntas-types';

config({ path: '.env.local', quiet: true });

const BASE = process.env.JUNTAS_BASE_URL ?? 'http://localhost:3000';
const { ADMIN_SECRET, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = process.env;
if (!ADMIN_SECRET || !NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  const requeridas = { ADMIN_SECRET, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY };
  const faltan = Object.entries(requeridas).filter(([, valor]) => !valor).map(([nombre]) => nombre);
  console.error(`Falta en .env.local: ${faltan.join(', ')}`);
  process.exit(1);
}

const ADMIN = { cookie: `admin_token=${ADMIN_SECRET}` };
const MARCA = `zz${Date.now().toString(36)}`;
const DIA = RANGO.hasta;
const NOCHE = { fecha: DIA, bloque: 'noche' };

let fallos = 0;
const respuestas: { ruta: string; texto: string }[] = [];
const personasCreadas: string[] = [];
const juntasCreadas: string[] = [];

function revisar(caso: string, esperado: unknown, real: unknown) {
  const ok = JSON.stringify(esperado) === JSON.stringify(real);
  if (!ok) fallos++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${caso}  | esperado ${JSON.stringify(esperado)} | real ${JSON.stringify(real)}`);
}

async function api(metodo: string, ruta: string, { cuerpo, token, headers }: {
  cuerpo?: unknown; token?: string; headers?: Record<string, string>;
} = {}) {
  const res = await fetch(`${BASE}/api/juntas${ruta}`, {
    method: metodo,
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(token && { 'x-juntas-token': token }), ...headers },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  respuestas.push({ ruta: `${metodo} ${ruta}`, texto });
  let datos = null;
  try { datos = JSON.parse(texto); } catch {}
  return { status: res.status, datos };
}

const leer = async (): Promise<EstadoJuntas> => (await api('GET', '')).datos;

async function crearPersona(nombre: string) {
  const { status, datos } = await api('POST', '/personas', { cuerpo: { nombre } });
  if (datos?.persona) personasCreadas.push(datos.persona.id);
  return { status, id: datos?.persona?.id as string, token: datos?.token as string };
}

async function probar() {
  revisar('fecha: día pasado dentro del calendario', 'Ese día ya pasó', errorDeFecha('2027-01-09', '2027-01-10'));
  revisar('fecha: hoy se puede', null, errorDeFecha('2027-01-10', '2027-01-10'));
  revisar('mejores momentos: más gente primero, empate por fecha, sin pasados',
    ['2027-01-12|tarde', '2027-01-11|manana', '2027-01-11|noche'],
    mejoresMomentos({
      hoy: '2027-01-11', personas: [], juntas: [],
      disponibilidad: {
        a: ['2027-01-10|noche', '2027-01-12|tarde', '2027-01-11|noche'],
        b: ['2027-01-10|noche', '2027-01-12|tarde', '2027-01-11|manana'],
      },
    }, 5).map((m) => `${m.fecha}|${m.bloque}`));

  const ana = await crearPersona(`${MARCA} Ana`);
  if (!ana.token) throw new Error(`no se pudo crear la persona de prueba (status ${ana.status})`);
  const beto = await crearPersona(`${MARCA} Beto`);
  revisar('crear persona', 200, ana.status);
  revisar('nombre repetido, con otras mayúsculas', 409, (await crearPersona(`${MARCA.toUpperCase()}  ANA`)).status);
  revisar('nombre vacío', 400, (await crearPersona('   ')).status);
  revisar('nombre de 31 caracteres', 400, (await crearPersona('x'.repeat(31))).status);
  revisar('cuerpo que no es un objeto', 400, (await api('POST', '/personas')).status);

  const cambiar = (marcar: unknown[], desmarcar: unknown[], token?: string) =>
    api('PUT', '/disponibilidad', { cuerpo: { marcar, desmarcar }, token });
  revisar('marcar un bloque', 200, (await cambiar([NOCHE], [], ana.token)).status);
  revisar('marcarlo de nuevo no falla', 200, (await cambiar([NOCHE], [], ana.token)).status);
  revisar('el bloque quedó marcado', [`${DIA}|noche`], (await leer()).disponibilidad[ana.id]);
  revisar('marcar sin token', 401, (await cambiar([NOCHE], [])).status);
  revisar('marcar con el id de Ana y el secreto de Beto', 401,
    (await cambiar([], [NOCHE], `${ana.id}.${beto.token.split('.')[1]}`)).status);
  revisar('marcar con token sin forma de token', 401, (await cambiar([NOCHE], [], 'hola')).status);
  revisar('fecha fuera de rango', 400, (await cambiar([{ ...NOCHE, fecha: '2027-03-01' }], [], ana.token)).status);
  revisar('fecha anterior a hoy', 400, (await cambiar([{ ...NOCHE, fecha: '2026-12-01' }], [], ana.token)).status);
  revisar('fecha inexistente', 400, (await cambiar([{ ...NOCHE, fecha: '2027-02-30' }], [], ana.token)).status);
  revisar('bloque inexistente', 400, (await cambiar([{ ...NOCHE, bloque: 'siesta' }], [], ana.token)).status);
  revisar('los rechazos no cambiaron nada', [`${DIA}|noche`], (await leer()).disponibilidad[ana.id]);
  revisar('desmarcar el bloque', 200, (await cambiar([], [NOCHE], ana.token)).status);
  revisar('el bloque quedó desmarcado', undefined, (await leer()).disponibilidad[ana.id]);

  const junta = { ...NOCHE, tipo: 'pool', hora: '21:00', lugar: 'Pool de prueba', nota: null };
  const creada = await api('POST', '/eventos', { cuerpo: junta, token: ana.token });
  const juntaId = creada.datos?.id as string;
  if (juntaId) juntasCreadas.push(juntaId);
  revisar('crear junta', 200, creada.status);
  revisar('crear junta sin token', 401, (await api('POST', '/eventos', { cuerpo: junta })).status);
  revisar('lugar de 81 caracteres', 400,
    (await api('POST', '/eventos', { cuerpo: { ...junta, lugar: 'x'.repeat(81) }, token: ana.token })).status);
  revisar('nota de 201 caracteres', 400,
    (await api('POST', '/eventos', { cuerpo: { ...junta, nota: 'x'.repeat(201) }, token: ana.token })).status);
  revisar('hora inválida', 400,
    (await api('POST', '/eventos', { cuerpo: { ...junta, hora: '25:00' }, token: ana.token })).status);

  const editada = { ...junta, tipo: 'juegos', hora: '20:30' };
  revisar('editar junta ajena', 403, (await api('PUT', `/eventos/${juntaId}`, { cuerpo: editada, token: beto.token })).status);
  revisar('editar junta propia', 200, (await api('PUT', `/eventos/${juntaId}`, { cuerpo: editada, token: ana.token })).status);
  const responderComoBeto = (respuesta: string) =>
    api('PUT', `/eventos/${juntaId}/asistencia`, { cuerpo: { respuesta }, token: beto.token });
  revisar('responder tal vez', 200, (await responderComoBeto('tal_vez')).status);
  revisar('cambiar la respuesta a voy', 200, (await responderComoBeto('voy')).status);
  revisar('respuesta inexistente', 400, (await responderComoBeto('quizás')).status);
  const leida = (await leer()).juntas.find((j) => j.id === juntaId);
  revisar('la junta refleja la edición y la respuesta',
    ['juegos', '20:30', { [beto.id]: 'voy' }], [leida?.tipo, leida?.hora, leida?.respuestas]);
  const quitarRespuesta = (opciones: Parameters<typeof api>[2]) =>
    api('DELETE', `/eventos/${juntaId}/asistencia/${beto.id}`, opciones);
  revisar('quitar una respuesta sin ser admin', 403, (await quitarRespuesta({ token: ana.token })).status);
  revisar('quitar una respuesta como admin', 200, (await quitarRespuesta({ headers: ADMIN })).status);
  revisar('la respuesta ya no está', {}, (await leer()).juntas.find((j) => j.id === juntaId)?.respuestas);

  await cambiar([NOCHE, { ...NOCHE, bloque: 'tarde' }], [], beto.token);
  const quitarBloque = (opciones: Parameters<typeof api>[2], persona = beto.id) =>
    api('PUT', `/personas/${persona}/disponibilidad`, { cuerpo: { marcar: [], desmarcar: [{ ...NOCHE, personas: 3 }] }, ...opciones });
  revisar('quitar un bloque ajeno sin ser admin', 403, (await quitarBloque({ token: ana.token })).status);
  revisar('quitar un bloque con id inválido', 400, (await quitarBloque({ headers: ADMIN }, 'hola')).status);
  revisar('quitar un bloque ajeno como admin', 200, (await quitarBloque({ headers: ADMIN })).status);
  revisar('solo se quitó ese bloque', [`${DIA}|tarde`], (await leer()).disponibilidad[beto.id]);

  revisar('cancelar junta ajena', 403, (await api('DELETE', `/eventos/${juntaId}`, { token: beto.token })).status);
  revisar('cancelar junta propia', 200, (await api('DELETE', `/eventos/${juntaId}`, { token: ana.token })).status);
  revisar('la junta ya no aparece', false, (await leer()).juntas.some((j) => j.id === juntaId));

  const huerfana = (await api('POST', '/eventos', { cuerpo: junta, token: beto.token })).datos?.id as string;
  if (huerfana) juntasCreadas.push(huerfana);
  revisar('borrar persona sin ser admin', 403, (await api('DELETE', `/personas/${beto.id}`, { token: beto.token })).status);
  revisar('borrar persona como admin', 200, (await api('DELETE', `/personas/${beto.id}`, { headers: ADMIN })).status);
  revisar('su junta queda sin creador', null, (await leer()).juntas.find((j) => j.id === huerfana)?.creadaPor);
  revisar('borrar junta como admin', 200, (await api('DELETE', `/eventos/${huerfana}`, { headers: ADMIN })).status);

  const visitar = (ruta: string) => fetch(`${BASE}${ruta}`, { redirect: 'manual' });
  const pagina = await visitar('/juntas');
  const html = await pagina.text();
  revisar('/juntas sin sesión', 200, pagina.status);
  revisar('/juntas lleva noindex', true, /<meta name="robots" content="noindex/.test(html));
  revisar('/juntas no enlaza rutas privadas', [], html.match(/href="\/(?:gastos|diet|history|admin|login)?"/g) ?? []);
  revisar('/juntas no muestra el modo admin', false, html.includes('Modo admin'));
  for (const ruta of ['/', '/gastos', '/diet', '/history', '/admin', '/juntas-otra']) {
    const res = await visitar(ruta);
    const destino = res.headers.get('location');
    revisar(`${ruta} sin sesión`, [307, '/login'], [res.status, destino && new URL(destino, BASE).pathname]);
  }
  revisar('/api/diet/log sin sesión', 401, (await visitar('/api/diet/log')).status);

  for (const tabla of ['personas', 'disponibilidad', 'eventos', 'asistencia']) {
    const res = await fetch(`${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/juntas_${tabla}?select=*&limit=1`, {
      headers: { apikey: NEXT_PUBLIC_SUPABASE_ANON_KEY!, Authorization: `Bearer ${NEXT_PUBLIC_SUPABASE_ANON_KEY}` },
    });
    revisar(`anon no lee juntas_${tabla}`, '42501', (await res.json()).code);
  }

  const conToken = respuestas.filter((r) => [ana, beto].some((p) => r.texto.includes(p.token.split('.')[1])));
  revisar('el token solo sale al crear la persona', ['POST /personas', 'POST /personas'], conToken.map((r) => r.ruta));
  const hashes = [ana, beto].map((p) => createHash('sha256').update(p.token).digest('hex'));
  revisar('ninguna respuesta trae hashes', 0,
    respuestas.filter((r) => r.texto.includes('token_hash') || hashes.some((h) => r.texto.includes(h))).length);
}

async function limpiar() {
  for (const id of juntasCreadas) await api('DELETE', `/eventos/${id}`, { headers: ADMIN });
  for (const id of personasCreadas) await api('DELETE', `/personas/${id}`, { headers: ADMIN });
  const estado = await leer();
  const restos = estado.personas.filter((p) => personasCreadas.includes(p.id)).length
    + estado.juntas.filter((j) => juntasCreadas.includes(j.id)).length;
  revisar('limpieza: no quedan datos de prueba', 0, restos);
}

async function main() {
  try {
    await probar();
  } catch (e) {
    fallos++;
    console.log('FAIL  el recorrido se cortó:', e instanceof Error ? e.message : e);
  }
  await limpiar();
  console.log(fallos === 0 ? '\nTodo PASS' : `\n${fallos} FAIL`);
  process.exit(fallos === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('No se pudo terminar la limpieza:', e instanceof Error ? e.message : e);
  process.exit(1);
});
