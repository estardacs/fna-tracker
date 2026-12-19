'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estilos } from './estilos';

export default function NombreQuitable({ nombre, etiqueta, onQuitar }: {
  nombre: string;
  etiqueta: string;
  onQuitar: () => Promise<unknown>;
}) {
  const [quitando, setQuitando] = useState(false);

  const quitar = async () => {
    setQuitando(true);
    await onQuitar().catch(() => {});
    setQuitando(false);
  };

  return (
    <span className="inline-flex items-center max-w-full rounded-lg bg-emerald-500/10 text-sm text-emerald-300 pl-2.5">
      <span className="min-w-0 break-words">{nombre}</span>
      <button
        type="button"
        onClick={quitar}
        disabled={quitando}
        aria-label={etiqueta}
        className={cn('w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-gray-400 hover:text-red-400 disabled:opacity-40 cursor-pointer', estilos.foco)}
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </span>
  );
}
