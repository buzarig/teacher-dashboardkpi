# Patronymic is shown but excluded from the identity key in split mode

When a Form asks for the name in separate questions, a Student is identified by the normalized "surname first-name" plus Group; an optional patronymic question is read for display only, and the Student's displayed full name is "surname first-name patronymic" from the most recent Submission that reaches the Student by its own key and Group and has a patronymic (otherwise the base full name it was created with). We chose this so that a forgotten, misspelled or later-added patronymic never splits a Dossier and adding a «По батькові» question to an existing Form never re-keys its Students. Consequences that look like bugs but are intended: in a single «ПІБ» Form the typed patronymic *is* compared, so «Коваль Ірина Петрівна» and «Коваль Ірина» are one Student in a split-mode Form but two in a single-mode Form (joined by a Merge); a Student's displayed name can change after a Sync with no action by the teacher; a Merge never carries the source's patronymic to the target; and changing only the patronymic question recomputes displayed names without moving any Submission. Two different people with the same surname, first name and Group who differ only by patronymic share a Dossier in split mode — accepted as rare.

## Considered Options

- **Patronymic as part of the identity key** — rejected: consistent with single mode, but missing or inconsistent patronymics split Dossiers, and adding the question to an existing Form would re-key every Student and its Aliases.
- **Ignore the patronymic entirely** — rejected: the full ПІБ must be shown.
- **Store the patronymic once as a Student attribute** — rejected: never fills in for Students created before the question existed, and needs its own editing UI.
