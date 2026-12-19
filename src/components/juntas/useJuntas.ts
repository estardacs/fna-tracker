'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { clave, type ClaveMomento, type EstadoJuntas, type Momento } from '@/lib/juntas-types';
import { ErrorApi, llamarApi, mensajeDe } from './api';
import { guardarToken, idDeToken } from './sesion';

const REFRESCO_MS = 30_000;

type Cambio = { id: number; personaId: string; marcar: Momento[]; desmarcar: Momento[] };

export type Guardado = 'nada' | 'guardando' | 'guardado' | 'error';

function aplicar(estado: EstadoJuntas, { personaId, marcar, desmarcar }: Cambio): EstadoJuntas {
  const claves = new Set<ClaveMomento>(estado.disponibilidad[personaId]);
  marcar.forEach((m) => claves.add(clave(m)));
  desmarcar.forEach((m) => claves.delete(clave(m)));
  return { ...estado, disponibilidad: { ...estado.disponibilidad, [personaId]: [...claves] } };
}

export function useJuntas(inicial: EstadoJuntas, token: string | null) {
  const [confirmado, setConfirmado] = useState(inicial);
  const [pendientes, setPendientes] = useState<Cambio[]>([]);
  const [guardado, setGuardado] = useState<Guardado>('nada');
  const [error, setError] = useState<string | null>(null);
  const cola = useRef<Promise<void>>(Promise.resolve());
  const escrituras = useRef(0);
  const siguienteId = useRef(0);

  // Una lectura que empezó antes de una escritura trae datos viejos: se descarta y se repite.
  const recargar = useCallback(async () => {
    for (;;) {
      const version = escrituras.current;
      const estado = await llamarApi<EstadoJuntas>('');
      if (version === escrituras.current) {
        setConfirmado(estado);
        return;
      }
    }
  }, []);

  useEffect(() => {
    const refrescar = () => {
      if (document.visibilityState === 'visible') recargar().catch(() => {});
    };
    const intervalo = setInterval(refrescar, REFRESCO_MS);
    document.addEventListener('visibilitychange', refrescar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', refrescar);
    };
  }, [recargar]);

  const anotarError = (e: unknown) => {
    if (e instanceof ErrorApi && e.status === 401) guardarToken(null);
    setError(mensajeDe(e));
  };

  const cambiarDisponibilidad = (marcar: Momento[], desmarcar: Momento[]) => {
    const personaId = idDeToken(token);
    if (!personaId || marcar.length + desmarcar.length === 0) return;

    const cambio = { id: siguienteId.current++, personaId, marcar, desmarcar };
    setPendientes((previos) => [...previos, cambio]);
    setGuardado('guardando');
    setError(null);

    cola.current = cola.current.then(async () => {
      let resultado: Guardado = 'guardado';
      try {
        await llamarApi('/disponibilidad', { metodo: 'PUT', cuerpo: { marcar, desmarcar }, token });
        setConfirmado((previo) => aplicar(previo, cambio));
      } catch (e) {
        resultado = 'error';
        anotarError(e);
      }
      escrituras.current++;
      setPendientes((previos) => previos.filter((p) => p.id !== cambio.id));
      if (cambio.id === siguienteId.current - 1) setGuardado(resultado);
    });
  };

  const ejecutar = async <T,>(ruta: string, metodo: string, cuerpo?: unknown): Promise<T> => {
    setError(null);
    try {
      const respuesta = await llamarApi<T>(ruta, { metodo, cuerpo, token });
      escrituras.current++;
      await recargar().catch(() => {});
      return respuesta;
    } catch (e) {
      anotarError(e);
      throw e;
    }
  };

  return {
    estado: pendientes.reduce(aplicar, confirmado),
    guardado,
    error,
    setError,
    cambiarDisponibilidad,
    ejecutar,
  };
}
