-- Juntas: página pública /juntas para coordinar juntas de juegos de mesa y pool.
--
-- Mismo candado que bank_* (ver 20260926120000_bank_tables.sql): GRANTs revocados y RLS sin
-- políticas. La página es pública, pero solo a través de src/lib/juntas-service.ts. NUNCA
-- crear una política anon_all acá: token_hash y las escrituras quedarían abiertas.
--
-- Se aplica con `supabase db query --linked`, no con `db push`. La transacción evita que las
-- tablas existan un instante con los GRANTs por defecto de Supabase.

BEGIN;

CREATE TABLE juntas_personas (
  id          uuid PRIMARY KEY,
  nombre      text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 30),
  token_hash  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX juntas_personas_nombre_idx ON juntas_personas (lower(nombre));

-- Una fila significa "libre". Desmarcar borra la fila.
CREATE TABLE juntas_disponibilidad (
  persona_id  uuid NOT NULL REFERENCES juntas_personas(id) ON DELETE CASCADE,
  fecha       date NOT NULL,
  bloque      text NOT NULL CHECK (bloque IN ('manana', 'tarde', 'noche')),
  PRIMARY KEY (persona_id, fecha, bloque)
);

CREATE TABLE juntas_eventos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo        text NOT NULL CHECK (tipo IN ('juegos', 'pool')),
  fecha       date NOT NULL,
  bloque      text NOT NULL CHECK (bloque IN ('manana', 'tarde', 'noche')),
  hora        time NOT NULL,
  lugar       text NOT NULL CHECK (char_length(lugar) BETWEEN 1 AND 80),
  nota        text CHECK (char_length(nota) <= 200),
  creada_por  uuid REFERENCES juntas_personas(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE juntas_asistencia (
  evento_id   uuid NOT NULL REFERENCES juntas_eventos(id) ON DELETE CASCADE,
  persona_id  uuid NOT NULL REFERENCES juntas_personas(id) ON DELETE CASCADE,
  respuesta   text NOT NULL CHECK (respuesta IN ('voy', 'tal_vez', 'no')),
  PRIMARY KEY (evento_id, persona_id)
);

REVOKE ALL ON juntas_personas, juntas_disponibilidad, juntas_eventos, juntas_asistencia
  FROM anon, authenticated;

ALTER TABLE juntas_personas       ENABLE ROW LEVEL SECURITY;
ALTER TABLE juntas_disponibilidad ENABLE ROW LEVEL SECURITY;
ALTER TABLE juntas_eventos        ENABLE ROW LEVEL SECURITY;
ALTER TABLE juntas_asistencia     ENABLE ROW LEVEL SECURITY;

COMMIT;
