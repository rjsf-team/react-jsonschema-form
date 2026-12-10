import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { v7Diff } from '../src/v7Diff.ts';
import type { CaseResult } from '../src/v7DiffRunner.ts';

// In a file of its own, so the npm the end-to-end test in v7Diff.test.ts runs stays real
vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

type Callback = (error: Error | null, output?: { stdout: string; stderr: string }) => void;

const result: CaseResult = { name: 'case', sample: 0, defaults: {}, retrieved: {}, errors: [] };

let dir: string;
let installs: { args: string[]; npmrc: string | undefined }[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'v7-diff-install-'));
  writeFileSync(join(dir, 'cases.json'), JSON.stringify([{ name: 'case', schema: {} }]));
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  installs = [];
  vi.mocked(execFile).mockImplementation(((file: string, args: string[], { cwd }: { cwd: string }, done: Callback) => {
    if (file === 'npm') {
      const npmrc = join(cwd, '.npmrc');
      installs.push({ args, npmrc: existsSync(npmrc) ? readFileSync(npmrc, 'utf8') : undefined });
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

  it("copies the app's .npmrc into each install, and asks npm to keep its error lines", async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    writeFileSync(join(dir, '.npmrc'), 'registry=https://npm.example.com/\n');
    await v7Diff(join(dir, 'cases.json'));
    expect(installs).toHaveLength(2);
    for (const { args, npmrc } of installs) {
      expect(npmrc).toBe('registry=https://npm.example.com/\n');
      expect(args).toContain('--loglevel=error');
      expect(args).not.toContain('--silent');
    }
  });

  it('copies no .npmrc where the app has none', async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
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
