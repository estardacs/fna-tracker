import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ZodError } from 'zod';
import { ErrorJuntas, autenticar } from '@/lib/juntas-service';

export async function esAdmin(): Promise<boolean> {
  const secret = process.env.ADMIN_SECRET;
  return !!secret && (await cookies()).get('admin_token')?.value === secret;
}

export async function exigirAdmin() {
  if (!(await esAdmin())) throw new ErrorJuntas(403, 'No autorizado');
}

export const personaDe = (req: NextRequest) => autenticar(req.headers.get('x-juntas-token'));

export const cuerpoDe = (req: NextRequest): Promise<unknown> => req.json().catch(() => null);

export async function responder(accion: () => Promise<unknown>) {
  try {
    return NextResponse.json((await accion()) ?? { ok: true });
  } catch (e) {
    if (e instanceof ErrorJuntas) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return NextResponse.json({ error: e.issues[0].message }, { status: 400 });
    console.error('[juntas]', e);
    return NextResponse.json({ error: 'Algo falló. Intenta de nuevo' }, { status: 500 });
  }
}
