const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400';

const BOTON = `min-h-11 rounded-lg px-4 text-sm font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 flex items-center justify-center gap-2 ${FOCO}`;

export const estilos = {
  foco: FOCO,
  tarjeta: 'bg-gray-900/50 border border-gray-800 rounded-xl hover:border-gray-700 transition-colors',
  titulo: 'text-gray-400 text-sm font-medium uppercase tracking-wider',
  campo: `w-full min-h-11 bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-base text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500 [color-scheme:dark]`,
  botonPrincipal: `${BOTON} bg-emerald-700 hover:bg-emerald-600 text-white`,
  botonSecundario: `${BOTON} bg-gray-900 hover:bg-gray-800 border border-gray-800 text-gray-300`,
  botonPeligro: `${BOTON} border border-red-500/30 text-red-400 hover:bg-red-500/10`,
};
