import { responder } from '@/lib/juntas-api';
import { leerEstado } from '@/lib/juntas-service';

export const dynamic = 'force-dynamic';

export const GET = () => responder(leerEstado);
