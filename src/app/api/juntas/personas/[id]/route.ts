import { NextRequest } from 'next/server';
import { exigirAdmin, responder } from '@/lib/juntas-api';
import { borrarPersona } from '@/lib/juntas-service';

export const DELETE = (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => {
    await exigirAdmin();
    await borrarPersona((await params).id);
  });
