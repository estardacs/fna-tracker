import { NextRequest } from 'next/server';
import { cuerpoDe, personaDe, responder } from '@/lib/juntas-api';
import { responderJunta } from '@/lib/juntas-service';

export const PUT = (req: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  responder(async () => responderJunta(await personaDe(req), (await params).id, await cuerpoDe(req)));
