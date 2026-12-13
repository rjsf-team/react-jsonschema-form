/**
 * The run-time warning IDs a v7 upgrade-guide entry's `warning` front-matter key lists, as `@rjsf/utils`' test of
 * `WARNING_CATEGORIES` and `@rjsf/codemod`'s `build-warnings` read them
 */
export function warningIds(markdown: string): string[] {
  const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)?.[1] ?? '';
  // A list written one item per `-` line is read as one ID, so it fails as unknown rather than going unchecked
  const list = /^warning:\s*(\[[^\]]*\]|.*?)[ \t]*(?:#.*)?$/m.exec(frontMatter)?.[1] ?? '';
  return list
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((id) => id.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean);
}
