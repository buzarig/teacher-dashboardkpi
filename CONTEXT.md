# Teacher Dashboard

A self-hosted app that collects Google Form submissions into a per-student dossier, so a teacher can see and export everything each student has submitted.

## Language

**Student**:
A learner identified by the combination of their full name and their group, as typed into a form. When a form asks for the name in separate questions, only surname + first name identify the Student; a patronymic is shown as part of the full name but never compared.
_Avoid_: User, respondent, account

**Group**:
A named class or cohort that a Student belongs to (e.g. "IT-21"); created automatically from Submissions, can be renamed or merged by the teacher.
_Avoid_: Class, team

**Form**:
A Google Form created by the teacher whose submissions flow into the app.
_Avoid_: Survey, questionnaire

**Submission**:
One completed response to a Form, belonging to at most one Student (exactly one once matched).
_Avoid_: Response, entry, record

**Answer**:
The value given to one question within a Submission.
_Avoid_: Reply, field value

**Connected Form**:
A Form the teacher has added in the app by pasting its link; only Connected Forms are synced.
_Avoid_: Linked form, registered form

**Sync**:
The periodic pull (every few minutes) of new Submissions from all Connected Forms into the app, performed by the teacher's Google Apps Script.
_Avoid_: Webhook, import, refresh

**Identity Fields**:
The questions in a Form that hold the Student's full name — one question (ПІБ), or separate questions for surname, first name and an optional patronymic (shown in the full name, not used for matching) — and Group; auto-detected by title, editable by the teacher per Form.
_Avoid_: Key fields, ID columns

**Patronymic**:
The «по батькові» part of a Ukrainian full name.
_Avoid_: Middle name

**Unmatched Submission**:
A Submission whose Identity Fields could not be detected or read, waiting for the teacher to assign it to a Student.
_Avoid_: Orphan, error, unknown entry

**Dossier**:
The teacher's view of a single Student with all of their Submissions across all Forms.
_Avoid_: Profile, card

**Merge**:
The teacher's manual action that moves all Submissions of one Student into another and removes the first; the fix for typos, swapped name order, and group changes.
_Avoid_: Link, dedupe, combine

**Group Merge**:
The teacher's manual action that moves all Students of one Group into another and removes the first.
_Avoid_: Merge (reserved for Students), combine groups

**Alias**:
A former full name + Group (or former Group name) remembered after a Merge, Group Merge, or rename, so future Submissions with it reach the surviving Student or Group.
_Avoid_: Synonym, redirect

**Teacher Note**:
Free-text note the teacher writes in a Student's Dossier; owned by the app, never synced to or from Google.
_Avoid_: Comment, remark

## Relationships

- A **Group** has many **Students**
- A **Student** has many **Submissions**
- A **Submission** belongs to exactly one **Form** and at most one **Student**
- A **Dossier** shows the latest **Submission** of one **Student** per **Form**, with earlier Submissions as history
- A **Student** has zero or one **Teacher Note**
- **Submissions** are read-only in the app; they are only changed in Google Forms
- A **Connected Form** produces many **Submissions** via **Sync**; a repeated **Sync** never duplicates a **Submission**
- A **Form** has one full-name **Identity Field** question, or two or three (surname, first name and an optional patronymic), and at most one group **Identity Field** (unset allowed)
- A **Submission** has many **Answers**
- A **Student** or **Group** has zero or more **Aliases**
- An **Unmatched Submission** becomes a regular **Submission** once the teacher assigns it to a **Student**

## Flagged ambiguities

- Student identity is self-reported (full name + group), with no verification — resolved: accepted trade-off; typos may create duplicate Students.
- "Same student" — resolved: two Submissions belong to the same Student only when full name and Group match after normalization (case, extra spaces, ё/е, apostrophe variants). Same name in different Groups = different Students. Everything else is fixed by a manual **Merge**; no fuzzy matching in the prototype. With separate name questions, the patronymic is ignored when comparing: the same surname, first name and Group are the same Student with or without a patronymic. With a single ПІБ question, a name with a patronymic and the same name without it are different Students; the teacher joins them with a **Merge**.
- "Same group" — resolved: Group names are compared after normalization (case, spaces, hyphens, Cyrillic/Latin look-alike letters such as І/I). The README recommends a dropdown question for Group; remaining variants are fixed by renaming or merging Groups.
