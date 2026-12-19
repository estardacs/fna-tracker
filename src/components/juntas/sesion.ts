import { useSyncExternalStore } from 'react';

const LLAVE = 'juntas-token';
const EVENTO = 'juntas-token';

const leer = () => localStorage.getItem(LLAVE);

function suscribir(avisar: () => void) {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener('storage', avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener('storage', avisar);
  };
}

export const useToken = () => useSyncExternalStore(suscribir, leer, () => null);

export const idDeToken = (token: string | null) => token?.split('.')[0] ?? null;

export function guardarToken(token: string | null) {
  if (token) localStorage.setItem(LLAVE, token);
  else localStorage.removeItem(LLAVE);
  window.dispatchEvent(new Event(EVENTO));
}

export const linkPersonal = (token: string) => `${location.origin}/juntas#yo=${token}`;

export function adoptarTokenDelLink() {
  const token = new URLSearchParams(location.hash.slice(1)).get('yo');
  if (!token) return;
  history.replaceState(null, '', location.pathname);

  const actual = leer();
  if (actual && actual !== token && !confirm('Este link es de otra persona. ¿Quieres usarlo en vez de tu nombre actual?')) {
    return;
  }
  guardarToken(token);
}
