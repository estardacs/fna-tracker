'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import {
  NOMBRE_BLOQUE, SEMANAS, clave, fechaLarga, mejoresMomentos,
  type ClaveMomento, type DatosJunta, type EstadoJuntas, type Momento, type Persona,
} from '@/lib/juntas-types';
import { cn } from '@/lib/utils';
import Calendario from './Calendario';
import Dialogo from './Dialogo';
import FormularioJunta, { juntaNueva } from './FormularioJunta';
import Identidad from './Identidad';
import ListaJuntas from './ListaJuntas';
import NombreQuitable from './NombreQuitable';
import { estilos } from './estilos';
import { adoptarTokenDelLink, guardarToken, idDeToken, useToken } from './sesion';
import { useJuntas, type Guardado } from './useJuntas';

const CUANTOS_MEJORES = 5;

const TEXTO_GUARDADO: Record<Guardado, string> = {
  nada: 'Toca un bloque para marcar que puedes',
  guardando: 'Guardando…',
  guardado: 'Guardado',
  error: 'No se guardó',
};

type Vista = 'mio' | 'grupo';
type Abierto = { tipo: 'momento'; momento: Momento } | { tipo: 'formulario'; juntaId?: string; datos: DatosJunta };

const semanaDe = (hoy: string) => Math.max(0, SEMANAS.findIndex((dias) => hoy <= dias[6]));

export default function JuntasApp({ inicial, admin }: { inicial: EstadoJuntas; admin: boolean }) {
  const token = useToken();
  const { estado, guardado, error, setError, cambiarDisponibilidad, ejecutar } = useJuntas(inicial, token);
  const [vistaElegida, setVista] = useState<Vista | null>(null);
  const [semana, setSemana] = useState(() => semanaDe(inicial.hoy));
  const [abierto, setAbierto] = useState<Abierto | null>(null);

  useEffect(() => {
    adoptarTokenDelLink();
    window.addEventListener('hashchange', adoptarTokenDelLink);
    return () => window.removeEventListener('hashchange', adoptarTokenDelLink);
  }, []);

  const { hoy, personas, disponibilidad, juntas } = estado;
  const yo = personas.find((p) => p.id === idDeToken(token));
  const vista = vistaElegida ?? (yo ? 'mio' : 'grupo');
  const mejores = mejoresMomentos(estado, CUANTOS_MEJORES);

  const conteo = new Map<ClaveMomento, number>();
  Object.values(disponibilidad).flat().forEach((c) => conteo.set(c, (conteo.get(c) ?? 0) + 1));

  const entrar = async (nombre: string) => {
    const { token: nuevo } = await ejecutar<{ persona: Persona; token: string }>('/personas', 'POST', { nombre });
    guardarToken(nuevo);
    setVista('mio');
  };

  const guardarJunta = async (datos: DatosJunta, juntaId?: string) => {
    await ejecutar(juntaId ? `/eventos/${juntaId}` : '/eventos', juntaId ? 'PUT' : 'POST', datos);
    setAbierto(null);
  };

  const borrarPersona = (persona: Persona) => {
    if (!confirm(`¿Borrar a ${persona.nombre} con toda su disponibilidad?`)) return;
    ejecutar(`/personas/${persona.id}`, 'DELETE').catch(() => {});
  };

  const quitarBloque = (persona: Persona, momento: Momento) =>
    ejecutar(`/personas/${persona.id}/disponibilidad`, 'PUT', { marcar: [], desmarcar: [momento] });

  const dibujarMomento = (momento: Momento) => {
    const pueden = personas.filter((p) => disponibilidad[p.id]?.includes(clave(momento)));
    return (
      <>
        <p className="text-sm text-gray-400 mb-2">
          {pueden.length === 0 ? 'Nadie ha marcado este bloque todavía.' : `Pueden ${pueden.length} de ${personas.length}:`}
        </p>
        <ul className="flex flex-wrap gap-2 mb-5">
          {pueden.map((p) => (
            <li key={p.id} className="max-w-full">
              {admin ? (
                <NombreQuitable
                  nombre={p.nombre}
                  etiqueta={`Quitar a ${p.nombre} de este bloque`}
                  onQuitar={() => quitarBloque(p, momento)}
                />
              ) : (
                <span className="block text-sm bg-emerald-500/10 text-emerald-300 rounded-lg px-2.5 py-1 break-words">{p.nombre}</span>
              )}
            </li>
          ))}
        </ul>
        {yo ? (
          <button
            type="button"
            onClick={() => setAbierto({ tipo: 'formulario', datos: juntaNueva(momento) })}
            className={cn(estilos.botonPrincipal, 'w-full')}
          >
            Proponer junta
          </button>
        ) : (
          <p className="text-sm text-gray-500">Pon tu nombre en la página para proponer una junta aquí.</p>
        )}
      </>
    );
  };

  return (
    <div className="space-y-10">
      <Identidad yo={yo} token={token} onEntrar={entrar} />

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 text-sm text-red-300">
          <span className="py-3">{error}</span>
          <button type="button" onClick={() => setError(null)} className={cn('min-h-11 px-2 cursor-pointer', estilos.foco)}>Cerrar</button>
        </div>
      )}

      <section>
        <h2 className={cn(estilos.titulo, 'mb-4')}>Mejores momentos</h2>
        {mejores.length === 0 ? (
          <p className="text-sm text-gray-500">Aún nadie marca sus días. Parte tú y mándale el link al resto.</p>
        ) : (
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {mejores.map((m) => (
              <li key={clave(m)}>
                <button
                  type="button"
                  onClick={() => setAbierto({ tipo: 'momento', momento: m })}
                  className={cn(estilos.tarjeta, estilos.foco, 'w-full h-full min-h-11 p-3 text-left cursor-pointer flex items-center justify-between gap-3')}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-gray-100 first-letter:uppercase">{fechaLarga(m.fecha)}</span>
                    <span className="block text-xs text-gray-500">{NOMBRE_BLOQUE[m.bloque]}</span>
                  </span>
                  <span className="shrink-0 text-2xl font-bold tracking-tight text-emerald-400">
                    {m.personas}
                    <span className="sr-only">{m.personas === 1 ? ' persona puede' : ' personas pueden'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section>
        <h2 className={cn(estilos.titulo, 'mb-4')}>Próximas juntas</h2>
        <ListaJuntas
          juntas={juntas}
          personas={personas}
          yo={yo}
          admin={admin}
          onResponder={(junta, respuesta) => ejecutar(`/eventos/${junta.id}/asistencia`, 'PUT', { respuesta })}
          onEditar={({ id: juntaId, tipo, fecha, bloque, hora, lugar, nota }) =>
            setAbierto({ tipo: 'formulario', juntaId, datos: { tipo, fecha, bloque, hora, lugar, nota } })}
          onCancelar={(junta) => ejecutar(`/eventos/${junta.id}`, 'DELETE')}
          onQuitarRespuesta={(junta, persona) => ejecutar(`/eventos/${junta.id}/asistencia/${persona.id}`, 'DELETE')}
        />
      </section>

      <section>
        <h2 className={cn(estilos.titulo, 'mb-4')}>Calendario</h2>
        <div role="group" aria-label="Vista del calendario" className="grid grid-cols-2 gap-1 bg-gray-900/50 p-1 rounded-lg border border-gray-800 mb-3 md:max-w-md">
          {([['mio', 'Mi disponibilidad'], ['grupo', 'Grupo']] as const).map(([valor, texto]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={vista === valor}
              onClick={() => setVista(valor)}
              className={cn(
                'min-h-11 rounded-md text-sm font-medium transition-colors cursor-pointer', estilos.foco,
                vista === valor ? 'bg-gray-800 text-white' : 'text-gray-500 hover:text-gray-300',
              )}
            >
              {texto}
            </button>
          ))}
        </div>

        {vista === 'mio' && !yo && (
          <p className="text-sm text-gray-500">Pon tu nombre arriba para marcar cuándo puedes.</p>
        )}

        {vista === 'mio' && yo && (
          <>
            <p aria-live="polite" className={cn('text-xs mb-3', guardado === 'error' ? 'text-red-400' : guardado === 'guardado' ? 'text-emerald-400' : 'text-gray-500')}>
              {TEXTO_GUARDADO[guardado]}
            </p>
            <Calendario
              modo="mio"
              hoy={hoy}
              semana={semana}
              onSemana={setSemana}
              mios={new Set(disponibilidad[yo.id])}
              onCambiar={cambiarDisponibilidad}
            />
          </>
        )}

        {vista === 'grupo' && (
          <>
            <p className="text-xs text-gray-500 mb-3">
              El número es cuánta gente puede. Toca un bloque para ver quiénes.
            </p>
            <Calendario
              modo="grupo"
              hoy={hoy}
              semana={semana}
              onSemana={setSemana}
              conteo={conteo}
              total={personas.length}
              onAbrir={(momento) => setAbierto({ tipo: 'momento', momento })}
            />
          </>
        )}
      </section>

      {admin && (
        <section className={cn(estilos.tarjeta, 'p-4')}>
          <h2 className={cn(estilos.titulo, 'flex items-center gap-2')}>
            <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            Modo admin
          </h2>
          <p className="text-xs text-gray-500 mt-1 mb-4">
            Solo tú ves esto. La ✕ junto a un nombre lo quita de ese bloque o de esa junta. Borrar a una persona
            también borra sus días y respuestas; las juntas que propuso quedan.
          </p>
          {personas.length === 0 ? (
            <p className="text-sm text-gray-500">Todavía no hay personas.</p>
          ) : (
            <ul className="divide-y divide-gray-800">
              {personas.map((persona) => (
                <li key={persona.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-100 break-words">{persona.nombre}</p>
                    <p className="text-xs text-gray-500">Bloques marcados: {disponibilidad[persona.id]?.length ?? 0}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => borrarPersona(persona)}
                    aria-label={`Borrar a ${persona.nombre}`}
                    className={cn(estilos.botonPeligro, 'shrink-0')}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Borrar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {abierto?.tipo === 'momento' && (
        <Dialogo
          titulo={`${fechaLarga(abierto.momento.fecha)}, ${NOMBRE_BLOQUE[abierto.momento.bloque].toLowerCase()}`}
          onCerrar={() => setAbierto(null)}
        >
          {dibujarMomento(abierto.momento)}
        </Dialogo>
      )}

      {abierto?.tipo === 'formulario' && (
        <Dialogo titulo={abierto.juntaId ? 'Editar junta' : 'Proponer junta'} onCerrar={() => setAbierto(null)}>
          <FormularioJunta
            inicial={abierto.datos}
            hoy={hoy}
            textoBoton={abierto.juntaId ? 'Guardar cambios' : 'Proponer'}
            onGuardar={(datos) => guardarJunta(datos, abierto.juntaId)}
          />
        </Dialogo>
      )}
    </div>
  );
}
