'use client';

import { FormEvent, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LARGO_MAXIMO, type Persona } from '@/lib/juntas-types';
import BotonCopiar from './BotonCopiar';
import { estilos } from './estilos';
import { linkPersonal } from './sesion';

export default function Identidad({ yo, token, onEntrar }: {
  yo: Persona | undefined;
  token: string | null;
  onEntrar: (nombre: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (yo && token) {
    return (
      <section className={`${estilos.tarjeta} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className="min-w-0">
          <p className="text-lg font-bold text-gray-100 break-words">Hola, {yo.nombre}</p>
          <p className="text-xs text-gray-500 mt-1">
            Con tu link sigues desde otro dispositivo. Es solo tuyo: quien lo tenga puede cambiar tus días.
          </p>
        </div>
        <BotonCopiar texto={() => linkPersonal(token)}>Copiar mi link</BotonCopiar>
      </section>
    );
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    await onEntrar(nombre).catch(() => {});
    setEnviando(false);
  };

  return (
    <form onSubmit={enviar} className={`${estilos.tarjeta} p-4`}>
      <label htmlFor="juntas-nombre" className="block text-lg font-bold text-gray-100">¿Quién eres?</label>
      <p className="text-xs text-gray-500 mt-1 mb-3">
        Pon tu nombre para marcar cuándo puedes. Sin cuenta ni clave; lo verá cualquiera que abra la página.
      </p>
      <div className="flex gap-2 max-w-md">
        <input
          id="juntas-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={LARGO_MAXIMO.nombre}
          required
          autoComplete="given-name"
          placeholder="Tu nombre"
          className={estilos.campo}
        />
        <button type="submit" disabled={enviando || !nombre.trim()} className={estilos.botonPrincipal}>
          {enviando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Entrar
        </button>
      </div>
    </form>
  );
}
