import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Dices } from 'lucide-react';
import FadeIn from '@/components/dashboard/FadeIn';
import JuntasApp from '@/components/juntas/JuntasApp';
import { esAdmin } from '@/lib/juntas-api';
import { leerEstado } from '@/lib/juntas-service';

export const dynamic = 'force-dynamic';

const TITULO = 'Juntas de verano';
const DESCRIPCION = 'Marca cuándo estás libre y armemos juntas de juegos de mesa y pool.';

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  openGraph: { title: TITULO, description: DESCRIPCION, locale: 'es_CL', type: 'website' },
  robots: { index: false, follow: false },
  manifest: null,
  appleWebApp: { title: TITULO },
};

function JuntasSkeleton() {
  return (
    <div className="space-y-10">
      <div className="h-28 rounded-xl bg-gray-900/40 border border-gray-800/50 animate-pulse" />
      <div className="grid gap-3 md:grid-cols-7">
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="h-16 md:h-48 rounded-xl bg-gray-900/40 border border-gray-800/50 animate-pulse"
            style={{ animationDelay: `${i * 50}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

async function JuntasData() {
  const [estado, admin] = await Promise.all([
    leerEstado().catch((e) => {
      console.error('[juntas]', e);
      return null;
    }),
    esAdmin(),
  ]);

  if (!estado) {
    return (
      <p role="alert" className="text-sm text-red-400">
        No pudimos cargar el calendario. Recarga la página en un rato.
      </p>
    );
  }

  return (
    <FadeIn>
      <JuntasApp inicial={estado} admin={admin} />
    </FadeIn>
  );
}

export default function JuntasPage() {
  return (
    <main lang="es" className="min-h-screen bg-black text-white p-4 md:p-12 font-sans selection:bg-emerald-500/30">
      <header className="mb-8 md:mb-12 border-b border-gray-800 pb-6 flex items-center gap-3">
        <div className="p-1.5 rounded-xl bg-gradient-to-br from-emerald-500/15 to-cyan-500/15 border border-emerald-500/20 flex-shrink-0">
          <Dices className="w-7 h-7 md:w-9 md:h-9 text-emerald-400" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-[length:200%_auto] bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 bg-clip-text text-transparent animate-gradient leading-none pb-1">
            Juntas de verano
          </h1>
          <p className="text-[10px] tracking-[0.25em] text-gray-600 uppercase mt-1">
            Juegos de mesa y pool
          </p>
        </div>
      </header>

      <Suspense fallback={<JuntasSkeleton />}>
        <JuntasData />
      </Suspense>
    </main>
  );
}
