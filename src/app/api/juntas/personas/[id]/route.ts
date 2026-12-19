import { NextRequest } from 'next/server';
import { esAdmin, responder } from '@/lib/juntas-api';
import { ErrorJuntas, borrarPersona } from '@/lib/juntas-service';

export const DELETE = (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => {
    if (!(await esAdmin())) throw new ErrorJuntas(403, 'No autorizado');
    await borrarPersona((await params).id);
  });
