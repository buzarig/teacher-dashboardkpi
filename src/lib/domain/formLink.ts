export type FormLinkResult =
  | { ok: true; formId: string; editorUrl: string }
  | { ok: false; code: 'responderLink' | 'notFormLink' };

/** Responder or short link: `forms.gle/`, `/forms/d/e/`, or `/viewform` before `?`/`#` or at the end. */
const RESPONDER = /forms\.gle\/|\/forms\/d\/e\/|\/viewform(?:[?#]|$)/;
/** Editor path; the optional `/u/<n>` account segment and one trailing segment (e.g. `/edit`) are allowed. */
const EDITOR_PATH = /^\/forms(?:\/u\/\d+)?\/d\/([A-Za-z0-9_-]{20,})(?:\/[^/]*)?\/?$/;
const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;

/** Pure. Extracts the Form ID from a pasted Google Form editor link. */
export function parseFormLink(input: string): FormLinkResult {
  const text = input.trim();
  if (RESPONDER.test(text)) return { ok: false, code: 'responderLink' };

  let url: URL;
  try {
    url = new URL(HAS_SCHEME.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, code: 'notFormLink' };
  }
  if (url.host !== 'docs.google.com') return { ok: false, code: 'notFormLink' };

  // Query parameters and fragments are not part of `pathname`, so they are ignored.
  const match = EDITOR_PATH.exec(url.pathname);
  const formId = match?.[1];
  if (formId === undefined) return { ok: false, code: 'notFormLink' };

  return { ok: true, formId, editorUrl: `https://docs.google.com/forms/d/${formId}/edit` };
}
