import { NextRequest } from 'next/server';
import { exigirAdmin, responder } from '@/lib/juntas-api';
import { borrarRespuesta } from '@/lib/juntas-service';

export const DELETE = (_req: NextRequest, { params }: { params: Promise<{ id: string; personaId: string }> }) =>
  responder(async () => {
    await exigirAdmin();
    const { id, personaId } = await params;
    await borrarRespuesta(id, personaId);
  });
