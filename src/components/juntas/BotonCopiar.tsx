'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { estilos } from './estilos';

export default function BotonCopiar({ texto, children }: { texto: () => string; children: string }) {
  const [resultado, setResultado] = useState<'copiado' | 'fallo' | null>(null);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto());
      setResultado('copiado');
    } catch {
      setResultado('fallo');
    }
    setTimeout(() => setResultado(null), 2500);
  };

  return (
    <button type="button" onClick={copiar} className={estilos.botonSecundario}>
      {resultado === 'copiado'
        ? <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
        : <Copy className="w-4 h-4" aria-hidden="true" />}
      <span aria-live="polite">
        {resultado === 'copiado' ? 'Copiado' : resultado === 'fallo' ? 'No se pudo copiar' : children}
      </span>
    </button>
  );
}
