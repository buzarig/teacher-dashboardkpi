export const REPO_URL = 'https://github.com/buzarig/teacher-dashboard';

export const README_URL = 'https://github.com/buzarig/teacher-dashboard#readme';

export const README_ANCHORS = {
  installScript: 'vstanovlennya-skryptu',
  noSync: 'nemaye-synkhronizatsiyi',
  envVars: 'zminni-seredovyshcha',
} as const;

export type ReadmeAnchor = (typeof README_ANCHORS)[keyof typeof README_ANCHORS];

export function readmeAnchorUrl(anchor: ReadmeAnchor): string {
  return REPO_URL + '#' + anchor;
}
