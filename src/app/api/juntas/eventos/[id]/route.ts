import { NextRequest } from 'next/server';
import { cuerpoDe, esAdmin, personaDe, responder } from '@/lib/juntas-api';
import { borrarJuntaComoAdmin, cancelarJunta, editarJunta } from '@/lib/juntas-service';

type Contexto = { params: Promise<{ id: string }> };

export const PUT = (req: NextRequest, { params }: Contexto) =>
  responder(async () => editarJunta(await personaDe(req), (await params).id, await cuerpoDe(req)));

export const DELETE = (req: NextRequest, { params }: Contexto) =>
  responder(async () => {
    const { id } = await params;
    if (await esAdmin()) return borrarJuntaComoAdmin(id);
    return cancelarJunta(await personaDe(req), id);
  });
