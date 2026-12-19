'use client';

import { FormEvent, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  BLOQUES, LARGO_MAXIMO, NOMBRE_BLOQUE, NOMBRE_TIPO, RANGO, TIPOS,
  type Bloque, type DatosJunta, type Momento,
} from '@/lib/juntas-types';
import { cn } from '@/lib/utils';
import { mensajeDe } from './api';
import { estilos } from './estilos';

const HORA_SUGERIDA: Record<Bloque, string> = { manana: '11:00', tarde: '16:00', noche: '21:00' };

export const juntaNueva = (momento: Momento): DatosJunta => ({
  ...momento, tipo: 'juegos', hora: HORA_SUGERIDA[momento.bloque], lugar: '', nota: null,
});

export default function FormularioJunta({ inicial, hoy, textoBoton, onGuardar }: {
  inicial: DatosJunta;
  hoy: string;
  textoBoton: string;
  onGuardar: (datos: DatosJunta) => Promise<void>;
}) {
  const [datos, setDatos] = useState(inicial);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambiar = (cambios: Partial<DatosJunta>) => setDatos((previos) => ({ ...previos, ...cambios }));

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      await onGuardar(datos);
    } catch (fallo) {
      setError(mensajeDe(fallo));
      setEnviando(false);
    }
  };

  const etiqueta = 'block text-xs font-medium text-gray-400 mb-1';

  return (
    <form onSubmit={enviar} className="space-y-4">
      <fieldset>
        <legend className={etiqueta}>¿Qué hacemos?</legend>
        <div className="grid grid-cols-2 gap-2">
          {TIPOS.map((tipo) => (
            <button
              key={tipo}
              type="button"
              aria-pressed={datos.tipo === tipo}
              onClick={() => cambiar({ tipo })}
              className={cn(
                estilos.botonSecundario,
                datos.tipo === tipo && (tipo === 'pool'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 hover:bg-emerald-500/20'
                  : 'bg-violet-500/20 border-violet-400 text-violet-200 hover:bg-violet-500/20'),
              )}
            >
              {NOMBRE_TIPO[tipo]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className={etiqueta}>Día</span>
        <input
          type="date"
          required
          min={hoy > RANGO.desde ? hoy : RANGO.desde}
          max={RANGO.hasta}
          value={datos.fecha}
          onChange={(e) => cambiar({ fecha: e.target.value })}
          className={estilos.campo}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className={etiqueta}>Bloque</span>
          <select value={datos.bloque} onChange={(e) => cambiar({ bloque: e.target.value as Bloque })} className={estilos.campo}>
            {BLOQUES.map((bloque) => <option key={bloque} value={bloque}>{NOMBRE_BLOQUE[bloque]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={etiqueta}>Hora</span>
          <input type="time" required value={datos.hora} onChange={(e) => cambiar({ hora: e.target.value })} className={estilos.campo} />
        </label>
      </div>

      <label className="block">
        <span className={etiqueta}>Lugar</span>
        <input
          required
          maxLength={LARGO_MAXIMO.lugar}
          value={datos.lugar}
          onChange={(e) => cambiar({ lugar: e.target.value })}
          placeholder="Donde el Nico"
          aria-describedby="juntas-aviso-lugar"
          className={estilos.campo}
        />
        <span id="juntas-aviso-lugar" className="block text-xs text-amber-400 mt-1">
          La página es pública, no pongas tu dirección exacta.
        </span>
      </label>

      <label className="block">
        <span className={etiqueta}>Nota (opcional)</span>
        <textarea
          rows={2}
          maxLength={LARGO_MAXIMO.nota}
          value={datos.nota ?? ''}
          onChange={(e) => cambiar({ nota: e.target.value })}
          placeholder="Lleven algo para picar"
          className={estilos.campo}
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      <button type="submit" disabled={enviando || !datos.lugar.trim()} className={cn(estilos.botonPrincipal, 'w-full')}>
        {enviando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        {textoBoton}
      </button>
    </form>
  );
}
