export type FormLinkResult =
  | { ok: true; formId: string; editorUrl: string }
  | { ok: false; code: 'responderLink' | 'notFormLink' };

const EDITOR_PATH = /^\/forms(?:\/u\/\d+)?\/d\/([A-Za-z0-9_-]{20,100})(?:\/[^/]*)?\/?$/;
const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;

export function parseFormLink(input: string): FormLinkResult {
  const text = input.trim();

  let url: URL;
  try {
    url = new URL(HAS_SCHEME.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, code: 'notFormLink' };
  }
  if (url.host === 'forms.gle') return { ok: false, code: 'responderLink' };
  if (url.host !== 'docs.google.com') return { ok: false, code: 'notFormLink' };

  if (/^\/forms(?:\/u\/\d+)?\/d\/e\//.test(url.pathname) || /\/viewform\/?$/.test(url.pathname)) {
    return { ok: false, code: 'responderLink' };
  }

  const match = EDITOR_PATH.exec(url.pathname);
  const formId = match?.[1];
  if (formId === undefined) return { ok: false, code: 'notFormLink' };

  return { ok: true, formId, editorUrl: `https://docs.google.com/forms/d/${formId}/edit` };
}
