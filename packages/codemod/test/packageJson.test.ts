import { packageJson, RAISED_TO } from '../src/v7/packageJson.ts';

const json = (value: object) => `${JSON.stringify(value, null, 2)}\n`;
const run = (source: string, file = 'package.json') => packageJson.run(source, file);
const reported = (source: string, file?: string) =>
  run(source, file).entries.map(({ slug, status, line }) => `${line} ${status} ${slug}`);

describe('package-json', () => {
  describe('@rjsf ranges', () => {
    it('raises each range that allows no v7 to the codemod’s version, keeping the formatting, and reports each as fixed', () => {
      const source =
        '{\n\t"dependencies": {"@rjsf/core": "^6.1.0", "@rjsf/mui": "6.x", "react": "^19.2.0", "react-dom": "^19.2.0"},\n' +
        '\t"devDependencies": { "@rjsf/utils": "~5.24.0 || ^6.0.0", "@rjsf/validator-ajv8": "6.11.1" }\n}';
      const { output, entries } = run(source);
      expect(output).toBe(
        `{\n\t"dependencies": {"@rjsf/core": "${RAISED_TO}", "@rjsf/mui": "${RAISED_TO}", "react": "^19.2.0", "react-dom": "^19.2.0"},\n` +
          `\t"devDependencies": { "@rjsf/utils": "${RAISED_TO}", "@rjsf/validator-ajv8": "${RAISED_TO}" }\n}`,
      );
      expect(entries.map(({ line, status, slug, note }) => `${line} ${status} ${slug}: ${note}`)).toEqual([
        ...['^6.1.0', '6.x'].map(
          (from) => `2 fixed every-rjsf-package-moves-to-7-together: raised \`${from}\` to \`${RAISED_TO}\``,
        ),
        ...['~5.24.0 || ^6.0.0', '6.11.1'].map(
          (from) => `3 fixed every-rjsf-package-moves-to-7-together: raised \`${from}\` to \`${RAISED_TO}\``,
        ),
      ]);
      // A second run changes and reports nothing
      expect(run(output).entries).toEqual([]);
    });

    it('reports a catalog spec, whose range is in pnpm-workspace.yaml, as possible', () => {
      const source = json({ dependencies: { '@rjsf/core': 'catalog:', 'react-dom': '^19.2.0' } });
      expect(run(source).entries).toEqual([
        expect.objectContaining({
          line: 3,
          status: 'possible',
          slug: 'every-rjsf-package-moves-to-7-together',
          note: `raise it to \`${RAISED_TO}\` in its catalog in \`pnpm-workspace.yaml\``,
        }),
      ]);
    });

    it('reports a v6 pin in pnpm-workspace.yaml’s overrides as possible, and leaves the file', () => {
      const source =
        'packages:\n  - packages/*\ncatalog:\n  "@rjsf/utils": ^6.0.0\noverrides:\n' +
        "  '@rjsf/core': 6.11.1 # pinned\r\n  \"@rjsf/core@6\": 6.11.1\n  '@rjsf/mui': ^7.0.0\n  '@rjsf/semantic-ui': ^6.0.0\n";
      const { output } = run(source, 'pnpm-workspace.yaml');
      expect(output).toBe(source);
      expect(reported(source, 'pnpm-workspace.yaml')).toEqual([
        '6 possible every-rjsf-package-moves-to-7-together',
        '7 possible every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('leaves a range that allows v7, a tag, a workspace or catalog spec and an unbounded range alone', () => {
      const source = json({
        dependencies: {
          '@rjsf/core': '^7.0.0-beta.1',
          '@rjsf/utils': 'workspace:*',
          '@rjsf/mui': 'catalog:',
          '@rjsf/antd': 'latest',
          '@rjsf/chakra-ui': '>=6',
          '@rjsf/daisyui': '^6 || ^7',
          '@rjsf/fluentui-rc': '*',
          react: '^19.2.0',
          'react-dom': '^19.2.0',
        },
      });
      expect(run(source).output).toBe(source);
    });

    it.each(['>=6.0.0 <7.0.0', '6.0.0 - 6.11.1', '<7', '<7.0.0', '<7.0.0-0', '<=6.11.1', '>=5 <=6'])(
      'raises the bounded range %s, which allows no v7',
      (range) => {
        expect(run(json({ dependencies: { '@rjsf/core': range, 'react-dom': '^19.2.0' } })).output).toBe(
          json({ dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' } }),
        );
      },
    );

    it.each(['^6.0.0 <=7', '6 <8', '^ 6.0.0', '= 6.0.0', '~ 6.1'])(
      'raises %s, whose first comparator allows 6.x alone',
      (range) => {
        expect(run(json({ dependencies: { '@rjsf/core': range, 'react-dom': '^19.2.0' } })).output).toBe(
          json({ dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' } }),
        );
      },
    );

    it.each(['>=6 <8', '6 - 7', '6.0.0 - 7.5.0', '<7.0.1', '<=7', '>=6', '<7.0.0-beta.1', '>=6 <7.0.0-beta.1'])(
      'leaves the range %s, which allows v7',
      (range) => {
        const source = json({ dependencies: { '@rjsf/core': range, 'react-dom': '^19.2.0' } });
        expect(run(source).output).toBe(source);
      },
    );

    it('reports an npm alias to a v6 @rjsf package as possible, and leaves it', () => {
      const source = json({
        dependencies: {
          '@rjsf/core': 'npm:@rjsf/core@^6.0.0',
          'rjsf-utils': 'npm:@rjsf/utils@^6.0.0',
          'rjsf-next': 'npm:@rjsf/utils@^7.0.0',
          'react-dom': '^19.2.0',
        },
      });
      expect(run(source).output).toBe(source);
      expect(reported(source)).toEqual([
        '3 possible every-rjsf-package-moves-to-7-together',
        '4 possible every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('reports a Yarn patch of a v6 @rjsf package as possible, and leaves it', () => {
      const patch = (range: string) => `patch:@rjsf/core@npm%3A${range}#~/.yarn/patches/@rjsf-core.patch`;
      const source = json({
        dependencies: { '@rjsf/core': patch('%5E6.0.0'), '@rjsf/utils': patch('7.0.0'), 'react-dom': '^19.2.0' },
        resolutions: { '@rjsf/core@npm:6.11.1': patch('6.11.1') },
      });
      expect(run(source).output).toBe(source);
      expect(run(source).entries.map(({ line, status, note }) => `${line} ${status}: ${note}`)).toEqual([
        `3 possible: make the patch again against \`${RAISED_TO}\``,
        `8 possible: make the patch again against \`${RAISED_TO}\``,
      ]);
    });

    it('reports a pnpm or Bun patchedDependencies key naming a v6 @rjsf version as possible, in both files, until it names v7', () => {
      const bun = json({
        dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' },
        patchedDependencies: { '@rjsf/core@6.11.1': 'patches/x.patch', '@rjsf/utils@7.0.0': 'patches/y.patch' },
      });
      expect(reported(bun)).toEqual(['7 possible every-rjsf-package-moves-to-7-together']);
      const source = json({
        dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' },
        pnpm: {
          patchedDependencies: {
            '@rjsf/core@6.11.1': 'patches/@rjsf__core@6.11.1.patch',
            '@rjsf/utils@7.0.0': 'patches/@rjsf__utils@7.0.0.patch',
            '@rjsf/mui': 'patches/@rjsf__mui.patch',
          },
        },
      });
      expect(run(source).output).toBe(source);
      expect(run(source).entries.map(({ line, status, note }) => `${line} ${status}: ${note}`)).toEqual([
        `8 possible: make the patch again against \`${RAISED_TO}\``,
      ]);
      const yaml =
        'patchedDependencies:\n  "@rjsf/core@6.11.1": patches/x.patch\n  \'@rjsf/utils@^6.0.0\': patches/y.patch\n' +
        '  "@rjsf/mui@7.0.0": patches/z.patch\noverrides:\n  "@rjsf/validator-ajv8@6.11.1": 6.11.1\n';
      expect(reported(yaml, 'pnpm-workspace.yaml')).toEqual([
        '2 possible every-rjsf-package-moves-to-7-together',
        '3 possible every-rjsf-package-moves-to-7-together',
        '6 possible every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('reports a Yarn patch whose range it can’t decode as possible, and still raises the other ranges', () => {
      const source = json({
        dependencies: {
          '@rjsf/core': 'patch:@rjsf/core@npm%3A%E0%A4%A#~/.yarn/patches/@rjsf-core.patch',
          '@rjsf/utils': '^6.0.0',
          'react-dom': '^19.2.0',
        },
      });
      expect(run(source).output).toBe(source.replace('"^6.0.0"', `"${RAISED_TO}"`));
      expect(reported(source)).toEqual([
        '3 possible every-rjsf-package-moves-to-7-together',
        '4 fixed every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('reports an exact pin on a 6.x before the last beside raising it, once a file, since the guide starts from 6.11.1', () => {
      const source = json({
        dependencies: { '@rjsf/mui': '6.0.0-beta.10', '@rjsf/utils': '^6.11.1', 'react-dom': '^19.2.0' },
      });
      expect(run(source).output).toBe(
        source.replace('"6.0.0-beta.10"', `"${RAISED_TO}"`).replace('"^6.11.1"', `"${RAISED_TO}"`),
      );
      expect(reported(source)).toEqual([
        '3 possible every-rjsf-package-moves-to-7-together',
        '3 fixed every-rjsf-package-moves-to-7-together',
        '4 fixed every-rjsf-package-moves-to-7-together',
      ]);
    });

    it.each(['6.3.0', '=6.0.0-beta.10', '6.11.1-rc.1'])('notes the pin %s once, for every package', (pin) => {
      const source = json({ dependencies: { '@rjsf/utils': pin, '@rjsf/validator-ajv8': pin } });
      const notes = run(source).entries.filter(({ status }) => status === 'possible');
      expect(notes.map(({ line, note }) => [line, note])).toEqual([
        [3, expect.stringContaining(`this file pinned \`${pin.replace('=', '')}\`, and the guide starts from 6.11.1`)],
      ]);
    });

    it.each(['^6.0.0-beta.10', '^6.0.0-0', '~6.3.0', '6.11.1', '6.12.0'])('leaves %s unnoted', (range) => {
      expect(
        reported(json({ dependencies: { '@rjsf/utils': range } })).filter((entry) => entry.includes('possible')),
      ).toEqual([]);
    });

    it('keeps a byte order mark', () => {
      expect(run(`﻿${json({ dependencies: { '@rjsf/core': '^6.0.0', 'react-dom': '^19.2.0' } })}`).output).toBe(
        `﻿${json({ dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' } })}`,
      );
    });

    it('flags a removed theme and leaves its range', () => {
      const source = json({ dependencies: { '@rjsf/semantic-ui': '^5.0.0', '@rjsf/utils': '^7.0.0' } });
      expect(run(source).output).toBe(source);
      expect(reported(source)).toEqual(['3 flagged semantic-ui-theme-removed']);
    });

    it('leaves a package v6 removed, which has no v7, in dependencies and overrides', () => {
      const source = json({
        dependencies: { '@rjsf/material-ui': '^5.0.0', '@rjsf/validator-ajv6': '^5.0.0', 'react-dom': '^19.2.0' },
        overrides: { '@rjsf/fluent-ui': '^5.0.0', '**/@rjsf/bootstrap-4': '^5.0.0' },
      });
      expect(run(source)).toEqual({ output: source, entries: [], exportedForms: [] });
    });

    it('raises a v6 pin in overrides, resolutions and pnpm.overrides, but not a selector or a removed theme', () => {
      const source = json({
        overrides: { '@rjsf/core': '^6.0.0', '@rjsf/semantic-ui': '^5.0.0' },
        resolutions: { '@rjsf/utils': '6.11.1', '@rjsf/core@6': '6.11.1' },
        pnpm: { overrides: { '@rjsf/validator-ajv8': '^6.0.0' } },
      });
      expect(run(source).output).toBe(
        json({
          overrides: { '@rjsf/core': RAISED_TO, '@rjsf/semantic-ui': '^5.0.0' },
          resolutions: { '@rjsf/utils': RAISED_TO, '@rjsf/core@6': '6.11.1' },
          pnpm: { overrides: { '@rjsf/validator-ajv8': RAISED_TO } },
        }),
      );
      expect(reported(source)).toEqual([
        '3 fixed every-rjsf-package-moves-to-7-together',
        '7 fixed every-rjsf-package-moves-to-7-together',
        '8 possible every-rjsf-package-moves-to-7-together',
        '12 fixed every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('reports a pin it can’t raise, behind a Yarn glob, a path or npm’s nesting, as possible', () => {
      const source = json({
        resolutions: { '**/@rjsf/utils': '6.11.1', 'app/@rjsf/core': '6.11.1' },
        overrides: { '@rjsf/core': { '.': '6.11.1' }, 'some-lib': { '@rjsf/utils': '6.11.1' } },
      });
      expect(run(source).output).toBe(source);
      expect(reported(source)).toEqual([
        '3 possible every-rjsf-package-moves-to-7-together',
        '4 possible every-rjsf-package-moves-to-7-together',
        '7 possible every-rjsf-package-moves-to-7-together',
        '11 possible every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('leaves a pin of another package under an @rjsf parent alone, and reports an @rjsf child or a catalog spec', () => {
      const source = json({
        dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' },
        resolutions: { '@rjsf/core/lodash': '4.17.21', '**/@rjsf/utils': 'catalog:' },
        pnpm: { overrides: { '@rjsf/core>lodash': '^4.17.21', 'some-lib>@rjsf/utils': '^6.0.0' } },
      });
      expect(run(source).output).toBe(source);
      expect(reported(source)).toEqual([
        '8 possible every-rjsf-package-moves-to-7-together',
        '13 possible every-rjsf-package-moves-to-7-together',
      ]);
      const yaml =
        "overrides:\n  '@rjsf/core>lodash': ^4.17.21\n  some-lib>@rjsf/utils: ^6.0.0\n" +
        "  '@rjsf/core@>=6': 6.11.1\n  '@rjsf/mui': npm:@rjsf/mui@^6.0.0\n";
      expect(reported(yaml, 'pnpm-workspace.yaml')).toEqual([
        '3 possible every-rjsf-package-moves-to-7-together',
        '4 possible every-rjsf-package-moves-to-7-together',
        '5 possible every-rjsf-package-moves-to-7-together',
      ]);
    });

    it('leaves an npm override that only sets the packages under a plain @rjsf key or a v7 selector alone, but not a v6 selector', () => {
      const source = json({
        dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' },
        overrides: {
          '@rjsf/mui': { react: '19.2.0' },
          '@rjsf/core@6': { react: '19.2.0' },
          '@rjsf/utils@^7': { react: '19.2.0' },
        },
      });
      expect(reported(source)).toEqual(['10 possible every-rjsf-package-moves-to-7-together']);
    });

    it('reports a pnpm override under a v6 @rjsf parent, which stops matching once raised, until the parent allows v7', () => {
      const source = json({
        dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' },
        pnpm: {
          overrides: {
            '@rjsf/core@6>react': '19.2.0',
            '@rjsf/core@^7>react': '19.2.0',
            '@rjsf/core@>=6>react': '19.2.0',
            'some-lib>@rjsf/mui@6>react': '19.2.0',
          },
        },
      });
      expect(reported(source)).toEqual([
        '8 possible every-rjsf-package-moves-to-7-together',
        '11 possible every-rjsf-package-moves-to-7-together',
      ]);
      const yaml = "overrides:\n  '@rjsf/core@6>react': 19.2.0\n  '@rjsf/core@^7>react': 19.2.0\n";
      expect(reported(yaml, 'pnpm-workspace.yaml')).toEqual(['2 possible every-rjsf-package-moves-to-7-together']);
    });

    it('leaves a pin it can’t raise alone once it allows v7', () => {
      const source = json({
        dependencies: { '@rjsf/core': RAISED_TO, 'react-dom': '^19.2.0' },
        resolutions: { '**/@rjsf/utils': RAISED_TO, '@rjsf/core@6': RAISED_TO },
        overrides: { '@rjsf/core': { '.': RAISED_TO }, 'some-lib': { '@rjsf/utils': RAISED_TO } },
      });
      expect(run(source).entries).toEqual([]);
      const yaml = `overrides:\n  '**/@rjsf/utils': ${RAISED_TO}\n  '@rjsf/core@6': ${RAISED_TO}\n`;
      expect(run(yaml, 'pnpm-workspace.yaml').entries).toEqual([]);
    });

    it('leaves a file that names no @rjsf package as it is, whether or not it is JSON', () => {
      expect(run('{ "name": "{{name}}", }').output).toBe('{ "name": "{{name}}", }');
    });

    it('throws on a file that isn’t JSON, so the run reports it and leaves it as it was', () => {
      expect(() => run('{ "dependencies": { "@rjsf/core": "^6.0.0", } }')).toThrow(SyntaxError);
      expect(() => run('["@rjsf/core"]')).toThrow('a package.json must hold a JSON object');
    });
  });

  describe('the packages v7 needs newer', () => {
    it('flags a range that allows a version below what v7 needs, wherever it is listed', () => {
      const source = json({
        dependencies: {
          '@rjsf/mui': '^7.0.0',
          '@mui/material': '^7.0.0',
          '@mui/icons-material': '^9.0.0',
          react: '^18.3.1 || ^19.2.0',
        },
        devDependencies: { '@types/react': '^19.2.0', 'react-dom': '19.2.0' },
        peerDependencies: { react: '>=19.2' },
        optionalDependencies: { '@mui/x-date-pickers': '^9.14.0' },
      });
      expect(run(source).output).toBe(source);
      expect(run(source).entries).toEqual([
        expect.objectContaining({
          line: 4,
          slug: 'mui-requires-material-9',
          note: 'v7 needs `@mui/material` 9.0.0 or later',
        }),
        expect.objectContaining({ line: 6, slug: 'react-19-2-required', status: 'flagged' }),
        expect.objectContaining({ line: 9, slug: 'types-react-19-2-18-required', status: 'flagged' }),
        expect.objectContaining({
          line: 16,
          slug: 'mui-requires-x-date-pickers-9-15',
          status: 'flagged',
          note: 'v7 needs `@mui/x-date-pickers` 9.15.0 or later',
        }),
      ]);
    });

    it('checks a theme’s own packages only beside that theme', () => {
      const source = json({
        dependencies: {
          '@rjsf/core': '^7.0.0',
          antd: '^5.0.0',
          '@mantine/core': '^8.0.0',
          '@mui/material': '^7.0.0',
          '@mui/x-date-pickers': '^9.14.0',
          react: '^19.2.0',
          'react-dom': '^19.2.0',
        },
      });
      expect(reported(source)).toEqual([]);
      expect(reported(source.replace('"@rjsf/core"', '"@rjsf/antd"'))).toEqual(['4 flagged antd-requires-antd-6-7']);
      expect(reported(source.replace('"@rjsf/core"', '"@rjsf/mantine"'))).toEqual([
        '5 flagged mantine-requires-mantine-9-6-3',
      ]);
      expect(reported(source.replace('"@rjsf/core"', '"@rjsf/mui"'))).toEqual([
        '6 flagged mui-requires-material-9',
        '7 flagged mui-requires-x-date-pickers-9-15',
      ]);
    });

    it.each([undefined, '9.15.0', '^9.19.0'])('leaves an absent or supported picker range (%s) unchanged', (range) => {
      const dependencies: Record<string, string> = { '@rjsf/mui': '^7.0.0', 'react-dom': '^19.2.0' };
      if (range) {
        dependencies['@mui/x-date-pickers'] = range;
      }
      const source = json({ dependencies });
      expect(run(source)).toEqual({ output: source, entries: [], exportedForms: [] });
    });

    it('reports a range it can’t read as possible', () => {
      const source = json({ dependencies: { '@rjsf/core': '^7.0.0', react: 'catalog:', 'react-dom': 'latest' } });
      expect(run(source).entries).toEqual([
        expect.objectContaining({
          line: 4,
          status: 'possible',
          note: 'can’t read `catalog:`; v7 needs `react` 19.2.0 or later',
        }),
        expect.objectContaining({ line: 5, status: 'possible', slug: 'react-19-2-required' }),
      ]);
    });

    it('reports nothing in a package.json that lists no @rjsf package', () => {
      expect(run(json({ engines: { node: '>=18' }, dependencies: { react: '^18.0.0' } })).entries).toEqual([]);
    });
  });

  describe('peers v7 added or dropped', () => {
    it('reports react-dom missing beside core or a theme, but not beside utils alone', () => {
      expect(reported(json({ dependencies: { '@rjsf/mui': '^7.0.0', react: '^19.2.0' } }))).toEqual([
        '3 possible react-dom-peer-of-core',
      ]);
      expect(reported(json({ dependencies: { '@rjsf/utils': '^7.0.0', react: '^19.2.0' } }))).toEqual([]);
    });

    it('reports chakra-react-select beside the chakra-ui theme', () => {
      const source = json({
        dependencies: { '@rjsf/chakra-ui': '^7.0.0', 'chakra-react-select': '^6.0.0', 'react-dom': '^19.2.0' },
      });
      expect(reported(source)).toEqual(['4 possible chakra-ui-drops-chakra-react-select-peer']);
      expect(reported(source.replace('chakra-ui"', 'mui"'))).toEqual([]);
    });

    it('reports @testing-library/jest-dom missing beside snapshot-tests', () => {
      const source = json({ devDependencies: { '@rjsf/snapshot-tests': '^7.0.0' } });
      expect(reported(source)).toEqual(['3 possible snapshot-tests-no-longer-requires-jest-dom']);
      expect(reported(source.replace('}\n}', ', "@testing-library/jest-dom": "^6.0.0" }\n}'))).toEqual([]);
    });
  });

  describe('Node', () => {
    it.each([
      ['>=20', 'flagged'],
      ['^22.0.0', 'flagged'],
      ['^22.18.0 || ^23.0.0', 'flagged'],
      ['^22.18.0 || ^24.11.0 || >=26.0.0', undefined],
      ['lts/*', 'possible'],
    ])('reads the engines range %s', (node, status) => {
      const { entries } = run(json({ engines: { node }, dependencies: { '@rjsf/utils': '^7.0.0' } }));
      expect(entries.map((entry) => entry.status)).toEqual(status ? [status] : []);
    });

    it.each([
      ['20', 'flagged'],
      ['v22.11.0', 'flagged'],
      ['22', undefined],
      ['v24.11', undefined],
      ['26.1.0', undefined],
      ['lts/iron', 'flagged'],
      ['lts/jod', undefined],
      ['lts/*', undefined],
      ['node', undefined],
      ['lts/unknown', 'possible'],
    ])('reads %s in .nvmrc and .node-version, where a part left out means its newest', (version, status) => {
      for (const file of ['.nvmrc', '.node-version']) {
        const { entries } = run(`${version}\n`, file);
        expect(entries.map((entry) => `${entry.status} ${entry.slug}`)).toEqual(
          status ? [`${status} node-22-18-or-later-required`] : [],
        );
      }
    });

    it('skips blank and comment lines in .nvmrc, and reports an empty one as possible', () => {
      expect(reported('# pinned for CI\n\n20\n', '.nvmrc')).toEqual(['3 flagged node-22-18-or-later-required']);
      expect(reported('\n', '.nvmrc')).toEqual(['1 possible node-22-18-or-later-required']);
    });
  });

  describe('paths v7 doesn’t publish', () => {
    it('flags a dist path in any other value, such as Jest’s moduleNameMapper', () => {
      const source = json({
        jest: { moduleNameMapper: { '^@rjsf/(.*)$': '<rootDir>/node_modules/@rjsf/$1/dist/index.cjs' } },
        dependencies: { '@rjsf/utils': '^7.0.0' },
      });
      expect(reported(source)).toEqual(['4 flagged esm-only-packages']);
    });

    it('flags a dist path and the engines range where no dependency is an @rjsf package, as in a workspace root', () => {
      const source = json({
        engines: { node: '>=18' },
        jest: { moduleNameMapper: { '^@rjsf/core$': '<rootDir>/node_modules/@rjsf/core/dist/core.cjs' } },
      });
      expect(reported(source)).toEqual(['3 flagged node-22-18-or-later-required', '7 flagged esm-only-packages']);
    });

    it('flags a UMD script in an HTML page', () => {
      const html =
        '<html>\n<script src="https://unpkg.com/@rjsf/core@5.0.0/dist/core.umd.js"></script>\n' +
        '<script type="module">import Form from "https://esm.sh/@rjsf/core";</script>\n</html>\n';
      expect(reported(html, 'index.html')).toEqual(['2 flagged umd-bundles-removed']);
    });
  });
});
