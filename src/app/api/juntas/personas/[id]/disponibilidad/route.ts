import { NextRequest } from 'next/server';
import { cuerpoDe, exigirAdmin, responder } from '@/lib/juntas-api';
import { guardarDisponibilidad } from '@/lib/juntas-service';

export const PUT = (req: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => {
    await exigirAdmin();
    await guardarDisponibilidad((await params).id, await cuerpoDe(req));
  });
