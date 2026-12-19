import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { FAVORITE_TEAMS } from '../../../shared/src/favorite-teams';

const repo = resolve(__dirname, '../../..');
const usage = 'Usage: pnpm -C backend run seed:demo --owner-email <email>\n';
const owner = "Demo.O'Connor@example.test";
const ownerArgs = ['--owner-email', owner];

describe('seed:demo CLI', () => {
  let scratch: string;
  let callLog: string;

  beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), 'fulbo-seed-cli-'));
    callLog = join(scratch, 'docker-call');
    writeFileSync(
      join(scratch, 'docker'),
      `#!/usr/bin/env node
const fs = require('node:fs');
const { FAKE_DOCKER_LOG, FAKE_DOCKER_STATUS, FAKE_DOCKER_OUTPUT, ...env } = process.env;
fs.appendFileSync(FAKE_DOCKER_LOG, JSON.stringify({
  args: process.argv.slice(2), env: Object.fromEntries(Object.entries(env).filter(([key]) =>
    /^(DOCKER_|COMPOSE_|DATABASE_URL$)/.test(key))), sql: fs.readFileSync(0, 'utf8'),
}) + '\\n');
if (FAKE_DOCKER_STATUS === '0') console.log(FAKE_DOCKER_OUTPUT);
else console.error(FAKE_DOCKER_OUTPUT);
process.exitCode = Number(FAKE_DOCKER_STATUS);
`,
      { mode: 0o755 },
    );
  });

  afterEach(() => rmSync(scratch, { recursive: true, force: true }));

  function run(
    args: string[],
    { mode = 'test', output = 'created', dockerStatus = '0' } = {},
  ) {
    const { status, stdout, stderr, error } = spawnSync(
      'pnpm',
      ['--silent', '-C', 'backend', 'run', 'seed:demo', ...args],
      {
        cwd: repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${scratch}${delimiter}${process.env.PATH}`,
          NODE_ENV: mode,
          DOCKER_CONTEXT: 'remote',
          DOCKER_HOST: 'tcp://remote.invalid:2376',
          DOCKER_CONFIG: '/untrusted/docker/config',
          DOCKER_TLS_VERIFY: '1',
          COMPOSE_FILE: 'remote-compose.yml',
          COMPOSE_ENV_FILES: 'remote.env',
          COMPOSE_PROJECT_NAME: 'wrong-project',
          DATABASE_URL: 'postgres://remote.invalid/production',
          FAKE_DOCKER_LOG: callLog,
          FAKE_DOCKER_OUTPUT: output,
          FAKE_DOCKER_STATUS: dockerStatus,
        },
      },
    );
    if (error) throw error;
    return { status, stdout, stderr };
  }

  it('prints help without contacting Docker', () => {
    expect(run(['--help'])).toEqual({
      status: 0,
      stdout: `${usage}\nSeeds only the running local Compose postgres. Sign in locally first.\n`,
      stderr: '',
    });
    expect(existsSync(callLog)).toBe(false);
  });

  it.each([
    { name: 'missing option', args: [] },
    { name: 'missing email', args: ['--owner-email'] },
    { name: 'invalid email', args: ['--owner-email', 'invalid'] },
    { name: 'unexpected option', args: [...ownerArgs, '--host', 'other'] },
  ])('rejects $name without contacting Docker', ({ args }) => {
    expect(run(args)).toEqual({ status: 2, stdout: '', stderr: usage });
    expect(existsSync(callLog)).toBe(false);
  });

  it('refuses production without contacting Docker', () => {
    expect(run(ownerArgs, { mode: 'production' })).toEqual({
      status: 1,
      stdout: '',
      stderr: 'Refusing to seed with NODE_ENV=production.\n',
    });
    expect(existsSync(callLog)).toBe(false);
  });

  it('sends 20 catalog-backed rows through one isolated Compose/psql invocation', () => {
    expect(run(ownerArgs)).toEqual({
      status: 0,
      stdout: 'Created Demo Tournament with 20 players.\n',
      stderr: '',
    });
    const calls = readFileSync(callLog, 'utf8').trim().split('\n');
    expect(calls).toHaveLength(1);
    const { args, env, sql } = JSON.parse(calls[0]) as {
      args: string[];
      env: Record<string, string>;
      sql: string;
    };
    expect(env).toEqual({ COMPOSE_DISABLE_ENV_FILE: '1' });
    expect(args).toEqual([
      '--context',
      'default',
      'compose',
      '--project-directory',
      repo,
      '-f',
      join(repo, 'docker-compose.yml'),
      'exec',
      '-T',
      'postgres',
      'env',
      '-i',
      '/usr/lib/postgresql/16/bin/psql',
      '-X',
      '-qAtw',
      '-v',
      'ON_ERROR_STOP=1',
      '--single-transaction',
      '-f',
      '-',
      '-h',
      '/var/run/postgresql',
      '-p',
      '5432',
      '-U',
      'postgres',
      '-d',
      'fulboapp',
      `--set=owner_email=${owner}`,
    ]);
    expect(sql).toContain(`:'owner_email'`);
    expect(sql).not.toContain(owner);
    const slugs = [...sql.matchAll(/\(\s*\d+,\s+'[^']+',\s+'([a-z-]+)',/g)].map(
      (match) => match[1],
    );
    expect(slugs).toHaveLength(20);
    expect(new Set(slugs).size).toBe(20);
    const catalog = new Set(FAVORITE_TEAMS.map(({ slug }) => slug));
    expect(slugs.every((slug) => catalog.has(slug))).toBe(true);
  });

  it.each([
    ['exists', 0, 'Demo Tournament already exists; no changes made.\n', ''],
    [
      'missing-owner',
      1,
      '',
      'No synced local user matches that email. Sign in locally first.\n',
    ],
    [
      'ambiguous-owner',
      1,
      '',
      'More than one synced local user matches that email; no changes made.\n',
    ],
  ] as const)(
    'reports the database result %s',
    (output, status, stdout, stderr) => {
      expect(run(ownerArgs, { output })).toEqual({ status, stdout, stderr });
      expect(readFileSync(callLog, 'utf8').trim().split('\n')).toHaveLength(1);
    },
  );

  it('reports a failed transaction without claiming success', () => {
    expect(
      run(ownerArgs, { dockerStatus: '3', output: 'ERROR: insert failed' }),
    ).toEqual({
      status: 1,
      stdout: '',
      stderr: 'Demo seed failed (Docker/psql exit 3).\nERROR: insert failed\n',
    });
    expect(readFileSync(callLog, 'utf8').trim().split('\n')).toHaveLength(1);
  });
});
