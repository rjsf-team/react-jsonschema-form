import type { ReactNode } from 'react';
import { useDoc, useDocsVersion } from '@docusaurus/plugin-content-docs/client';
import { isUpgradeGuideDir } from '@site/plugins/upgrade-guide/layout.js';
import { CodemodTransform } from '@site/src/components/UpgradeGuide/CodemodTransform.tsx';
import { relatedLinks } from '@site/src/components/UpgradeGuide/filters.ts';
import { ReadWith } from '@site/src/components/UpgradeGuide/ReadWith.tsx';
import { WarnsAs } from '@site/src/components/UpgradeGuide/WarnsAs.tsx';
import Footer from '@theme-original/DocItem/Footer';

/**
 * An upgrade guide entry's page names the runtime warnings its `warning` lists, the transform its `codemod` names and
 * the entries its `related` names above the footer. The related titles come from the docs plugin's version metadata,
 * so the links render with the page on the server.
 */
export default function FooterWrapper(): ReactNode {
  const { metadata, frontMatter } = useDoc();
  const { docs } = useDocsVersion();
  const { related, warning, codemod } = frontMatter as { related?: string[]; warning?: string[]; codemod?: string };
  return (
    <>
      {isUpgradeGuideDir(metadata.sourceDirName) && (
        <>
          <WarnsAs ids={warning ?? []} />
          <CodemodTransform name={codemod} />
          {related !== undefined && <ReadWith entries={relatedLinks(metadata, related, docs)} />}
        </>
      )}
      <Footer />
    </>
  );
}
