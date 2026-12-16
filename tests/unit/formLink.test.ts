import { describe, expect, it } from 'vitest';
import { parseFormLink } from '@/lib/domain/formLink';

const ID = '1FAIpQLSf_abcDEF-123456789xyz';
const EDITOR = `https://docs.google.com/forms/d/${ID}/edit`;

describe('parseFormLink: editor links', () => {
  it('accepts the longest ID supported by sync', () => {
    const formId = 'a'.repeat(100);
    expect(parseFormLink(EDITOR.replace(ID, formId))).toMatchObject({ ok: true, formId });
  });

  it.each([
    ['a responder URL inside a query', `${EDITOR}?next=https://forms.gle/example`],
    ['the plain editor link', `https://docs.google.com/forms/d/${ID}/edit`],
    ['an account segment /u/0/', `https://docs.google.com/forms/u/0/d/${ID}/edit`],
    ['an account segment /u/12/', `https://docs.google.com/forms/u/12/d/${ID}/edit`],
    ['query parameters', `https://docs.google.com/forms/d/${ID}/edit?usp=sharing&x=1`],
    ['a fragment', `https://docs.google.com/forms/d/${ID}/edit#responses`],
    ['a query and a fragment', `https://docs.google.com/forms/d/${ID}/edit?pli=1#settings`],
    ['a trailing slash after /edit', `https://docs.google.com/forms/d/${ID}/edit/`],
    ['no suffix', `https://docs.google.com/forms/d/${ID}`],
    ['no suffix with a trailing slash', `https://docs.google.com/forms/d/${ID}/`],
    ['a missing scheme', `docs.google.com/forms/d/${ID}/edit`],
    ['a missing scheme with /u/0/ and a query', `docs.google.com/forms/u/0/d/${ID}/edit?usp=sharing`],
    ['an http scheme', `http://docs.google.com/forms/d/${ID}/edit`],
    ['surrounding whitespace', `  https://docs.google.com/forms/d/${ID}/edit \n`],
  ])('extracts the Form ID from %s', (_label, input) => {
    expect(parseFormLink(input)).toEqual({ ok: true, formId: ID, editorUrl: EDITOR });
  });

  it('accepts an ID of exactly 20 characters', () => {
    const id = 'a'.repeat(20);
    expect(parseFormLink(`https://docs.google.com/forms/d/${id}/edit`)).toEqual({
      ok: true,
      formId: id,
      editorUrl: `https://docs.google.com/forms/d/${id}/edit`,
    });
  });
});

describe('parseFormLink: responder links', () => {
  it.each([
    ['a trailing slash after viewform', `https://docs.google.com/forms/d/${ID}/viewform/`],
    ['a /viewform link', `https://docs.google.com/forms/d/e/${ID}/viewform`],
    ['a /viewform link with a query', `https://docs.google.com/forms/d/e/${ID}/viewform?usp=sf_link`],
    ['a /viewform link with a fragment', `https://docs.google.com/forms/d/${ID}/viewform#top`],
    ['a /viewform link on an editor ID', `https://docs.google.com/forms/d/${ID}/viewform`],
    ['a /forms/d/e/ link without /viewform', `https://docs.google.com/forms/d/e/${ID}/formResponse`],
    ['a forms.gle short link', 'https://forms.gle/AbCdEf123456'],
    ['a forms.gle short link without a scheme', 'forms.gle/AbCdEf123456'],
  ])('refuses %s', (_label, input) => {
    expect(parseFormLink(input)).toEqual({ ok: false, code: 'responderLink' });
  });
});

describe('parseFormLink: not a Form link', () => {
  it.each([
    ['plain text', 'моя форма'],
    ['an empty string', ''],
    ['whitespace only', '   '],
    ['another site', 'https://example.com/forms/d/' + ID + '/edit'],
    ['a look-alike host', `https://docs.google.com.example.com/forms/d/${ID}/edit`],
    ['another Google host', `https://drive.google.com/forms/d/${ID}/edit`],
    ['a Google Docs document', `https://docs.google.com/document/d/${ID}/edit`],
    ['a Google Sheets link', `https://docs.google.com/spreadsheets/d/${ID}/edit`],
    ['the Forms home page', 'https://docs.google.com/forms/'],
    ['an ID shorter than 20 characters', 'https://docs.google.com/forms/d/abc123/edit'],
    ['an ID longer than 100 characters', EDITOR.replace(ID, 'a'.repeat(101))],
    ['an ID of 19 characters', `https://docs.google.com/forms/d/${'a'.repeat(19)}/edit`],
    ['an ID with forbidden characters', `https://docs.google.com/forms/d/${ID}.x/edit`],
    ['extra path segments', `https://docs.google.com/forms/d/${ID}/edit/more`],
  ])('refuses %s', (_label, input) => {
    expect(parseFormLink(input)).toEqual({ ok: false, code: 'notFormLink' });
  });
});
