// Links point to the upstream repository's README, so they work in every fork.

export const REPO_URL = 'https://github.com/buzarig/teacher-dashboard';

export const README_URL = 'https://github.com/buzarig/teacher-dashboard#readme';

/** Explicit ASCII anchors in the README (`<a id="…"></a>`). */
export const README_ANCHORS = {
  installScript: 'vstanovlennya-skryptu',
  noSync: 'nemaye-synkhronizatsiyi',
  envVars: 'zminni-seredovyshcha',
} as const;

export type ReadmeAnchor = (typeof README_ANCHORS)[keyof typeof README_ANCHORS];

export function readmeAnchorUrl(anchor: ReadmeAnchor): string {
  return REPO_URL + '#' + anchor;
}
