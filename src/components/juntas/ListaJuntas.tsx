'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import {
  NOMBRE_RESPUESTA, NOMBRE_TIPO, RESPUESTAS, fechaLarga,
  type Junta, type Persona, type Respuesta,
} from '@/lib/juntas-types';
import { cn } from '@/lib/utils';
import BotonCopiar from './BotonCopiar';
import NombreQuitable from './NombreQuitable';
import { estilos } from './estilos';

const personasCon = (junta: Junta, personas: Persona[], respuesta: Respuesta) =>
  personas.filter((p) => junta.respuestas[p.id] === respuesta);

const nombresCon = (junta: Junta, personas: Persona[], respuesta: Respuesta) =>
  personasCon(junta, personas, respuesta).map((p) => p.nombre);

function resumen(junta: Junta, personas: Persona[]) {
  const van = nombresCon(junta, personas, 'voy');
  const talVez = nombresCon(junta, personas, 'tal_vez');
  return [
    `${junta.tipo === 'pool' ? '🎱' : '🎲'} ${NOMBRE_TIPO[junta.tipo]}: ${fechaLarga(junta.fecha)}, ${junta.hora}`,
    `📍 ${junta.lugar}`,
    junta.nota,
    van.length > 0 && `Van: ${van.join(', ')}`,
    talVez.length > 0 && `Tal vez: ${talVez.join(', ')}`,
    `Responde acá: ${location.origin}/juntas`,
  ].filter(Boolean).join('\n');
}

export default function ListaJuntas({ juntas, personas, yo, admin, onResponder, onEditar, onCancelar, onQuitarRespuesta }: {
  juntas: Junta[];
  personas: Persona[];
  yo: Persona | undefined;
  admin: boolean;
  onResponder: (junta: Junta, respuesta: Respuesta) => Promise<unknown>;
  onEditar: (junta: Junta) => void;
  onCancelar: (junta: Junta) => Promise<unknown>;
  onQuitarRespuesta: (junta: Junta, persona: Persona) => Promise<unknown>;
}) {
  const [ocupada, setOcupada] = useState<string | null>(null);

  const conEspera = async (junta: Junta, accion: () => Promise<unknown>) => {
    setOcupada(junta.id);
    await accion().catch(() => {});
    setOcupada(null);
  };

  if (juntas.length === 0) {
    return (
      <p className="text-sm text-gray-500">
        Todavía no hay juntas. Toca un bloque en «Grupo» y propón la primera.
      </p>
    );
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {juntas.map((junta) => {
        const esMia = !!yo && junta.creadaPor === yo.id;
        const creador = personas.find((p) => p.id === junta.creadaPor);
        return (
          <li key={junta.id} className={cn(estilos.tarjeta, 'p-4 flex flex-col gap-3')}>
            <div>
              <span className={cn(
                'inline-block text-xs font-medium px-2 py-0.5 rounded mb-2',
                junta.tipo === 'pool' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-violet-500/10 text-violet-400',
              )}>
                {NOMBRE_TIPO[junta.tipo]}
              </span>
              <h3 className="font-bold text-gray-100 first-letter:uppercase">
                {fechaLarga(junta.fecha)}, {junta.hora}
              </h3>
              <p className="text-sm text-gray-400 break-words">{junta.lugar}</p>
              {junta.nota && <p className="text-sm text-gray-500 mt-1 break-words whitespace-pre-line">{junta.nota}</p>}
              {creador && <p className="text-xs text-gray-500 mt-1">Propuesta por {creador.nombre}</p>}
            </div>

            <dl className="text-sm space-y-1">
              {RESPUESTAS.map((respuesta) => {
                const quienes = personasCon(junta, personas, respuesta);
                if (quienes.length === 0 && respuesta !== 'voy') return null;
                return (
                  <div key={respuesta} className="flex gap-2">
                    <dt className="shrink-0 text-gray-500">
                      {respuesta === 'voy' ? 'Van' : respuesta === 'no' ? 'No pueden' : 'Tal vez'} ({quienes.length})
                    </dt>
                    <dd className="text-gray-300 break-words min-w-0">
                      {admin && quienes.length > 0 ? (
                        <span className="flex flex-wrap gap-2">
                          {quienes.map((persona) => (
                            <NombreQuitable
                              key={persona.id}
                              nombre={persona.nombre}
                              etiqueta={`Quitar la respuesta de ${persona.nombre}`}
                              onQuitar={() => onQuitarRespuesta(junta, persona)}
                            />
                          ))}
                        </span>
                      ) : quienes.map((p) => p.nombre).join(', ') || 'Nadie todavía'}
                    </dd>
                  </div>
                );
              })}
            </dl>

            {yo && (
              <div role="group" aria-label="Tu respuesta" className="grid grid-cols-3 gap-2">
                {RESPUESTAS.map((respuesta) => {
                  const elegida = junta.respuestas[yo.id] === respuesta;
                  return (
                    <button
                      key={respuesta}
                      type="button"
                      aria-pressed={elegida}
                      disabled={ocupada === junta.id}
                      onClick={() => conEspera(junta, () => onResponder(junta, respuesta))}
                      className={cn(
                        estilos.botonSecundario, 'px-1 gap-1',
                        elegida && 'bg-emerald-700 border-emerald-400 text-white hover:bg-emerald-700',
                      )}
                    >
                      {elegida && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                      {NOMBRE_RESPUESTA[respuesta]}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-2 mt-auto">
              <BotonCopiar texto={() => resumen(junta, personas)}>Copiar resumen</BotonCopiar>
              {esMia && (
                <button type="button" onClick={() => onEditar(junta)} className={estilos.botonSecundario}>Editar</button>
              )}
              {(esMia || admin) && (
                <button
                  type="button"
                  disabled={ocupada === junta.id}
                  onClick={() => {
                    if (confirm('¿Cancelar esta junta? Se borra para todos.')) conEspera(junta, () => onCancelar(junta));
                  }}
                  className={estilos.botonPeligro}
                >
                  {esMia ? 'Cancelar junta' : 'Borrar junta'}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
