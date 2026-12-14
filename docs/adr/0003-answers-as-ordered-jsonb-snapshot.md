# Answers stored as an ordered, title-keyed JSONB snapshot

Each Submission stores its Answers as a JSONB array `[{ q, a, itemId? }]` in the order the Form presents them, and a question's identity is its title; there is no questions table. We chose this so that the teacher can add, remove or reorder questions in Google Forms at any time with no migrations and no code changes. The cost is deliberate: renaming a question splits its column into two in the Dossier and export, and duplicate titles are disambiguated with " (2)", " (3)" by position. An array is used instead of a JSONB object because Postgres does not preserve object key order. Google's `itemId` is stored as metadata only, so linking renamed questions by item id remains possible later via a data migration.

## Considered Options

- **Normalized `questions` (keyed by Google item id) + `answers` tables** — rejected for the prototype: more schema and contract complexity for a benefit (rename tracking) the teacher did not ask for.
- **JSONB object keyed by title + separate order array** — rejected: two structures to keep in sync.
- **One column per question** — rejected: requires a schema change whenever the Form changes.
