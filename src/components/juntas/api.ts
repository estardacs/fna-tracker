export class ErrorApi extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function llamarApi<T>(
  ruta: string,
  { metodo = 'GET', cuerpo, token }: { metodo?: string; cuerpo?: unknown; token?: string | null } = {},
): Promise<T> {
  const res = await fetch(`/api/juntas${ruta}`, {
    method: metodo,
    cache: 'no-store',
    headers: {
      ...(cuerpo !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { 'x-juntas-token': token }),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  }).catch(() => {
    throw new ErrorApi(0, 'Sin conexión. Intenta de nuevo');
  });

  const datos = await res.json().catch(() => null);
  if (!res.ok || !datos) throw new ErrorApi(res.status, datos?.error ?? 'Algo falló. Intenta de nuevo');
  return datos;
}

export const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'Algo falló. Intenta de nuevo');
