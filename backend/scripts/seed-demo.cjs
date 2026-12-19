const { spawnSync } = require('node:child_process');
const { join, resolve } = require('node:path');

const repo = resolve(__dirname, '../..');
const usage = 'Usage: pnpm -C backend run seed:demo --owner-email <email>';
const tournamentId = 'cdc78366-8145-4bca-ba3d-85f242b072ef';

// Favorite-team slugs are checked against the shared catalog by the CLI test.
// Keep this fixture explicit so the seed is stable across catalog reorderings.
const sql = `
WITH owner AS (
  SELECT id FROM public.users WHERE email = :'owner_email' FOR KEY SHARE
), new_tournament AS (
  INSERT INTO public.tournaments (id, name, visibility, type, format)
  SELECT '${tournamentId}', 'Demo Tournament', 'PRIVATE', 'USER', NULL
  WHERE (SELECT count(*) FROM owner) = 1
  ON CONFLICT (id) DO NOTHING
  RETURNING id
), roster (slot, name, slug, ability, posicion, velocidad, misses) AS (
  VALUES
    ( 1, 'Abril Molina',    'aldosivi',                       8, 'OFENSIVO',  'ALTA',  0),
    ( 2, 'Bruno Vidal',      'argentinos-juniors',             6, 'ARQUERO',   'BAJA',  1),
    ( 3, 'Camila Luna',      'atletico-tucuman',               5, 'DEFENSIVO', 'MEDIA', 0),
    ( 4, 'Diego Reyes',      'banfield',                       9, 'DEFENSIVO', 'ALTA',  2),
    ( 5, 'Elena Ruiz',       'barracas-central',               2, 'OFENSIVO',  'MEDIA', 3),
    ( 6, 'Facundo Acosta',   'belgrano',                       7, 'OFENSIVO',  'BAJA',  0),
    ( 7, 'Gabriela Ibarra',  'boca-juniors',                  10, 'ARQUERO',   'MEDIA', 1),
    ( 8, 'Hugo Silva',       'central-cordoba-santiago-del-estero', 4, 'DEFENSIVO', 'BAJA',  0),
    ( 9, 'Ines Peralta',     'defensa-y-justicia',              3, 'OFENSIVO',  'ALTA',  1),
    (10, 'Javier Medina',    'deportivo-riestra',              1, 'DEFENSIVO', 'MEDIA', 2),
    (11, 'Lucia Romero',     'estudiantes-la-plata',           6, 'DEFENSIVO', 'ALTA',  0),
    (12, 'Mateo Rojas',      'estudiantes-rio-cuarto',         9, 'OFENSIVO',  'MEDIA', 0),
    (13, 'Nadia Torres',     'gimnasia-la-plata',              5, 'OFENSIVO',  'BAJA',  1),
    (14, 'Oscar Sosa',       'gimnasia-mendoza',               4, 'ARQUERO',   'ALTA',  0),
    (15, 'Paula Herrera',   'huracan',                        8, 'DEFENSIVO', 'BAJA',  2),
    (16, 'Ramiro Castro',   'independiente',                  7, 'OFENSIVO',  'ALTA',  1),
    (17, 'Sofia Alvarez',   'independiente-rivadavia',        3, 'DEFENSIVO', 'MEDIA', 0),
    (18, 'Tomas Navarro',   'instituto',                      6, 'DEFENSIVO', 'MEDIA', 0),
    (19, 'Valeria Campos',  'lanus',                          2, 'OFENSIVO',  'BAJA',  3),
    (20, 'Walter Vega',     'newells-old-boys',               8, 'OFENSIVO',  'MEDIA', 0)
), inserted_players AS (
  INSERT INTO public.players (
    "tournamentId", "userId", role, name, "favoriteTeamSlug", "displayPreference",
    ability, posicion, velocidad, misses
  )
  SELECT new_tournament.id, CASE WHEN slot = 1 THEN owner.id END,
    (CASE WHEN slot = 1 THEN 'OWNER' ELSE 'USER' END)::public.players_role_enum,
    roster.name, slug, 'FAVORITE_TEAM', ability, posicion::public.players_posicion_enum,
    velocidad::public.players_velocidad_enum, misses
  FROM new_tournament CROSS JOIN owner CROSS JOIN roster
  RETURNING id
)
SELECT CASE
  WHEN NOT EXISTS (SELECT FROM owner) THEN 'missing-owner'
  WHEN (SELECT count(*) FROM owner) > 1 THEN 'ambiguous-owner'
  WHEN EXISTS (SELECT FROM inserted_players) THEN 'created'
  ELSE 'exists' -- the seed ID already exists, possibly from a concurrent run
END;
`;

function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(`${usage}\n\nSeeds only the running local Compose postgres. Sign in locally first.`);
    return 0;
  }
  if (process.env.NODE_ENV?.trim().toLowerCase() === 'production') {
    console.error('Refusing to seed with NODE_ENV=production.');
    return 1;
  }
  if (args.length !== 2 || args[0] !== '--owner-email' || !/^[^\s@]+@[^\s@]+$/u.test(args[1])) {
    console.error(usage);
    return 2;
  }

  // Select the checked-in service under Docker's local default context. Neither
  // ambient Compose settings nor the project's dotenv file may switch targets.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(DOCKER_|COMPOSE_|DATABASE_URL$)/i.test(key),
  ));
  env.COMPOSE_DISABLE_ENV_FILE = '1';
  const result = spawnSync('docker', [
    '--context', 'default', 'compose', '--project-directory', repo,
    '-f', join(repo, 'docker-compose.yml'), 'exec', '-T', 'postgres',
    // Clear the container's environment before libpq starts. Use its Unix
    // socket and the DB/user from docker-compose.yml, never a connection URL.
    'env', '-i', '/usr/lib/postgresql/16/bin/psql', '-X', '-qAtw',
    '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', '-',
    '-h', '/var/run/postgresql', '-p', '5432', '-U', 'postgres', '-d', 'fulboapp',
    `--set=owner_email=${args[1]}`,
  ], { cwd: repo, env, input: sql, encoding: 'utf8' });

  if (result.error) {
    console.error(`Could not run local Docker Compose: ${result.error.message}`);
    return 1;
  }
  if (result.status !== 0) {
    console.error(`Demo seed failed (Docker/psql exit ${result.status ?? result.signal}).`);
    if (result.stderr) process.stderr.write(result.stderr);
    return 1;
  }

  switch (result.stdout.trim()) {
    case 'created':
      console.log('Created Demo Tournament with 20 players.');
      return 0;
    case 'exists':
      console.log('Demo Tournament already exists; no changes made.');
      return 0;
    case 'missing-owner':
      console.error('No synced local user matches that email. Sign in locally first.');
      return 1;
    case 'ambiguous-owner':
      console.error('More than one synced local user matches that email; no changes made.');
      return 1;
    default:
      console.error('Demo seed returned an unexpected result.');
      return 1;
  }
}

process.exitCode = main(process.argv.slice(2));
