import { NextRequest } from 'next/server';
import { cuerpoDe, personaDe, responder } from '@/lib/juntas-api';
import { crearJunta } from '@/lib/juntas-service';

export const POST = (req: NextRequest) =>
  responder(async () => crearJunta(await personaDe(req), await cuerpoDe(req)));
