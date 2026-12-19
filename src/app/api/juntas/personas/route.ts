import { NextRequest } from 'next/server';
import { cuerpoDe, responder } from '@/lib/juntas-api';
import { crearPersona } from '@/lib/juntas-service';

export const POST = (req: NextRequest) => responder(async () => crearPersona(await cuerpoDe(req)));
