'use client';

import { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estilos } from './estilos';

export default function Dialogo({ titulo, onCerrar, children }: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialogo = ref.current;
    dialogo?.showModal();
    return () => dialogo?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={titulo}
      onCancel={(e) => { e.preventDefault(); onCerrar(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl border border-gray-800 bg-gray-950 text-white backdrop:bg-black/70"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <h2 className="text-lg font-bold tracking-tight text-gray-100 first-letter:uppercase pt-2">{titulo}</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className={cn('w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-gray-500 hover:text-white hover:bg-gray-900 cursor-pointer', estilos.foco)}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
