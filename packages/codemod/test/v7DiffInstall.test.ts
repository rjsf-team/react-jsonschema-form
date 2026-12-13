import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { v7Diff } from '../src/v7Diff.ts';
import type { CaseResult } from '../src/v7DiffRunner.ts';

// In a file of its own, so the npm the end-to-end test in v7Diff.test.ts runs stays real
vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

type Callback = (error: Error | null, output?: { stdout: string; stderr: string }) => void;

const result: CaseResult = { name: 'case', sample: 0, defaults: {}, retrieved: {}, errors: [] };

let dir: string;
let installs: { args: string[]; cwd: string; npmrc: string | undefined }[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'v7-diff-install-'));
  writeFileSync(join(dir, 'cases.json'), JSON.stringify([{ name: 'case', schema: {} }]));
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  installs = [];
  vi.mocked(execFile).mockImplementation(((file: string, args: string[], { cwd }: { cwd: string }, done: Callback) => {
    if (file === 'npm') {
      const npmrc = join(cwd, '.npmrc');
      installs.push({ args, cwd, npmrc: existsSync(npmrc) ? readFileSync(npmrc, 'utf8') : undefined });
      done(null, { stdout: '', stderr: '' });
    } else {
      done(null, { stdout: JSON.stringify([result]), stderr: 'could not merge allOf\n' });
    }
  }) as unknown as typeof execFile);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('v7Diff installs', () => {
  it("passes each version's warnings on, each line marked with its version", async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    expect(await v7Diff(join(dir, 'cases.json'))).toEqual([]);
    expect(stderr.mock.calls.map(([text]) => String(text)).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'v6: could not merge allOf\n',
      'v7: could not merge allOf\n',
    ]);
  });

  it('writes no warning before both installs are removed, since a closed stderr ends the process', async () => {
    const left: string[][] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation(() => {
      left.push(installs.map(({ cwd }) => cwd).filter((cwd) => existsSync(cwd)));
      return true;
    });
    await v7Diff(join(dir, 'cases.json'));
    expect(left).toEqual([[], []]);
  });

  it("copies the app's .npmrc into each install, and asks npm to keep its error lines", async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    writeFileSync(join(dir, '.npmrc'), 'registry=https://npm.example.com/\n');
    await v7Diff(join(dir, 'cases.json'));
    expect(installs).toHaveLength(2);
    for (const { args, npmrc } of installs) {
      expect(npmrc).toBe('registry=https://npm.example.com/\n');
      expect(args).toContain('--loglevel=error');
      expect(args).not.toContain('--silent');
      expect(args).toEqual(
        expect.arrayContaining([
          '--legacy-peer-deps=false',
          '--include=peer',
          '--no-global',
          '--location=project',
          '--no-workspaces',
        ]),
      );
    }
  });

  it("copies the monorepo root's .npmrc where the package it runs in has none", async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    writeFileSync(join(dir, '.npmrc'), 'registry=https://npm.example.com/\n');
    const app = join(dir, 'packages/app');
    mkdirSync(app, { recursive: true });
    vi.mocked(process.cwd).mockReturnValue(app);
    await v7Diff(join(dir, 'cases.json'));
    expect(installs.map(({ npmrc }) => npmrc)).toEqual(Array(2).fill('registry=https://npm.example.com/\n'));
  });

  it("keeps the root's registry where the package's own .npmrc doesn't set one, and lets the package's win", async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    writeFileSync(join(dir, '.npmrc'), 'registry=https://npm.example.com/\nfund=true');
    const app = join(dir, 'app');
    mkdirSync(app);
    writeFileSync(join(app, '.npmrc'), 'fund=false\n');
    vi.mocked(process.cwd).mockReturnValue(app);
    await v7Diff(join(dir, 'cases.json'));
    const both = 'registry=https://npm.example.com/\nfund=true\nfund=false\n';
    expect(installs.map(({ npmrc }) => npmrc)).toEqual([both, both]);
  });

  it('gives Windows, where npm needs a shell, one command and no arguments beside it', async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
    const commands: unknown[] = [];
    vi.mocked(execFile).mockImplementation(((file: string, ...rest: unknown[]) => {
      const done = rest.at(-1) as Callback;
      if (file.startsWith('npm')) {
        commands.push([file, ...rest.slice(0, -1)]);
      }
      done(null, { stdout: JSON.stringify([result]), stderr: '' });
    }) as unknown as typeof execFile);
    await v7Diff(join(dir, 'cases.json'));
    expect(commands).toHaveLength(2);
    expect(commands[0]).toEqual([
      expect.stringMatching(/^npm install .*@rjsf\/utils@6\.11\.1 @rjsf\/validator-ajv8@6\.11\.1$/),
      [],
      expect.objectContaining({ shell: true }),
    ]);
  });

  it('copies no .npmrc from above the git root', async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    writeFileSync(join(dir, '.npmrc'), 'registry=https://npm.example.com/\n');
    const app = join(dir, 'app');
    mkdirSync(join(app, '.git'), { recursive: true });
    vi.mocked(process.cwd).mockReturnValue(app);
    await v7Diff(join(dir, 'cases.json'));
    expect(installs.map(({ npmrc }) => npmrc)).toEqual([undefined, undefined]);
  });

  it('fails with what npm said when an install fails', async () => {
    vi.mocked(execFile).mockImplementation(((_file: string, _args: string[], _options: object, done: Callback) => {
      done(new Error('Command failed: npm install\nnpm error code ECONNREFUSED'));
    }) as unknown as typeof execFile);
    await expect(v7Diff(join(dir, 'cases.json'))).rejects.toThrow('ECONNREFUSED');
  });
});
