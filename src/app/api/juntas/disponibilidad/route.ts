import { NextRequest } from 'next/server';
import { cuerpoDe, personaDe, responder } from '@/lib/juntas-api';
import { guardarDisponibilidad } from '@/lib/juntas-service';

export const PUT = (req: NextRequest) =>
  responder(async () => guardarDisponibilidad(await personaDe(req), await cuerpoDe(req)));
