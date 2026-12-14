import { describe, expect, it } from 'vitest';
import { detectIdentityFields, isPatronymicMatch } from '@/lib/domain/detect';

const single = (question: string) => ({ mode: 'single', question, partial: false });

describe('detectIdentityFields: full name in one question', () => {
  it.each([
    ['ПІБ'],
    ['ФИО'],
    ["Прізвище та ім'я"],
    ['Прізвище та ім’я'],
    ['Прізвище та імʼя'],
    ['П.І.Б.'],
    ['Full name'],
    ['Ваше ПІБ:'],
    ["Ім'я і прізвище"],
    ['Фамилия и имя'],
    ['Повне імʼя студента'],
  ])('detects %s', (title) => {
    expect(detectIdentityFields(['Коментар', title, 'Оцінка']).name).toEqual(single(title));
  });

  it('treats a title matching both surname and first name as one question', () => {
    const title = "Прізвище, ім'я, по батькові";
    expect(detectIdentityFields([title]).name).toEqual(single(title));
  });

  it('does not match short abbreviations inside longer words', () => {
    expect(detectIdentityFields(['Опис фіолетового кольору']).name).toBeNull();
  });
});

describe('detectIdentityFields: split surname and first name', () => {
  it('combines surname and first name from two questions', () => {
    expect(detectIdentityFields(["Ім'я", 'Прізвище', 'Група'])).toEqual({
      name: { mode: 'split', surname: 'Прізвище', firstName: "Ім'я", patronymic: null },
      group: 'Група',
    });
  });

  it('accepts English and Russian keywords', () => {
    expect(detectIdentityFields(['Last name', 'First name']).name).toEqual({
      mode: 'split',
      surname: 'Last name',
      firstName: 'First name',
      patronymic: null,
    });
    expect(detectIdentityFields(['Фамилия', 'Имя']).name).toEqual({
      mode: 'split',
      surname: 'Фамилия',
      firstName: 'Имя',
      patronymic: null,
    });
  });

  it('takes the first match of each in Form order', () => {
    expect(detectIdentityFields(['Прізвище', "Ім'я", 'Прізвище батька', "Ім'я друга"]).name).toEqual({
      mode: 'split',
      surname: 'Прізвище',
      firstName: "Ім'я",
      patronymic: null,
    });
  });
});

describe('detectIdentityFields: partial name', () => {
  it('uses a lone surname question with partial: true', () => {
    expect(detectIdentityFields(['Прізвище', 'Група']).name).toEqual({
      mode: 'single',
      question: 'Прізвище',
      partial: true,
    });
  });

  it('uses a lone first-name question with partial: true', () => {
    expect(detectIdentityFields(["Ім'я", 'Група']).name).toEqual({
      mode: 'single',
      question: "Ім'я",
      partial: true,
    });
  });
});

describe('detectIdentityFields: patronymic exclusion', () => {
  it.each([["Ім'я по батькові"], ["Ім'я по-батькові"], ['Имя отчество']])('%s is not a first name', (title) => {
    expect(detectIdentityFields([title]).name).toBeNull();
    expect(detectIdentityFields(['Прізвище', title]).name).toEqual({
      mode: 'single',
      question: 'Прізвище',
      partial: true,
    });
  });

  it('does not treat a plain "name" as a first name', () => {
    expect(detectIdentityFields(['Name']).name).toBeNull();
  });
});

describe('detectIdentityFields: Group', () => {
  it.each([['Група'], ['Номер групи'], ['Группа'], ['Group'], ['Ваша група?'], ['Учебная группа']])(
    'detects %s',
    (title) => {
      expect(detectIdentityFields(['ПІБ', title]).group).toBe(title);
    },
  );

  it('does not match "group" inside a longer word', () => {
    expect(detectIdentityFields(['ПІБ', 'Groups of words']).group).toBeNull();
  });

  it('lets the name win in "ПІБ та група" and takes the Group from a later question', () => {
    expect(detectIdentityFields(['ПІБ та група', 'Коментар', 'Група'])).toEqual({
      name: single('ПІБ та група'),
      group: 'Група',
    });
  });

  it('leaves the Group unset when only the name question mentions it', () => {
    expect(detectIdentityFields(['ПІБ та група', 'Коментар'])).toEqual({
      name: single('ПІБ та група'),
      group: null,
    });
  });
});

describe('detectIdentityFields: roles and order', () => {
  it('never puts one question in two roles', () => {
    const titles = ['Прізвище групи', "Ім'я"];
    const result = detectIdentityFields(titles);
    expect(result).toEqual({
      name: { mode: 'split', surname: 'Прізвище групи', firstName: "Ім'я", patronymic: null },
      group: null,
    });
  });

  it('picks the first match in Form order', () => {
    expect(detectIdentityFields(['Коментар', 'ПІБ', 'ФИО', 'Група', 'Группа'])).toEqual({
      name: single('ПІБ'),
      group: 'Група',
    });
  });

  it('prefers a single full-name question over an earlier split pair', () => {
    expect(detectIdentityFields(['Прізвище', "Ім'я", 'ПІБ']).name).toEqual(single('ПІБ'));
  });

  it('returns null for both roles when nothing matches', () => {
    expect(detectIdentityFields(['Коментар', 'Оцінка', 'Name'])).toEqual({ name: null, group: null });
    expect(detectIdentityFields([])).toEqual({ name: null, group: null });
  });
});

describe('detectIdentityFields: exclude', () => {
  it('never picks a Teacher-set full-name question as the Group', () => {
    expect(detectIdentityFields(['Група', 'Номер групи'], new Set(['Група'])).group).toBe('Номер групи');
    expect(detectIdentityFields(['Група'], new Set(['Група'])).group).toBeNull();
  });

  it('drops excluded titles from the full-name role', () => {
    expect(detectIdentityFields(['ПІБ', 'ФИО'], new Set(['ПІБ'])).name).toEqual(single('ФИО'));
  });

  it('drops excluded titles from the surname and first-name roles', () => {
    expect(detectIdentityFields(['Прізвище', "Ім'я"], new Set(['Прізвище'])).name).toEqual({
      mode: 'single',
      question: "Ім'я",
      partial: true,
    });
    expect(detectIdentityFields(['Прізвище', "Ім'я"], new Set(["Ім'я"])).name).toEqual({
      mode: 'single',
      question: 'Прізвище',
      partial: true,
    });
  });

  it('returns nothing when every candidate is excluded', () => {
    expect(detectIdentityFields(['ПІБ', 'Група'], new Set(['ПІБ', 'Група']))).toEqual({
      name: null,
      group: null,
    });
  });
});

describe('detectIdentityFields: patronymic examples', () => {
  it.each([
    {
      titles: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
      expected: {
        name: {
          mode: 'split',
          surname: 'Прізвище',
          firstName: "Ім'я",
          patronymic: 'По батькові',
        },
        group: 'Група',
      },
    },
    {
      titles: ['Прізвище', "Ім'я", 'Група'],
      expected: {
        name: {
          mode: 'split',
          surname: 'Прізвище',
          firstName: "Ім'я",
          patronymic: null,
        },
        group: 'Група',
      },
    },
    {
      titles: ['ПІБ', 'По батькові', 'Група'],
      expected: { name: single('ПІБ'), group: 'Група' },
    },
    {
      titles: ['Фамилия', 'Имя', 'Отчество', 'Группа'],
      expected: {
        name: {
          mode: 'split',
          surname: 'Фамилия',
          firstName: 'Имя',
          patronymic: 'Отчество',
        },
        group: 'Группа',
      },
    },
  ])('detects $titles', ({ titles, expected }) => {
    expect(detectIdentityFields(titles)).toEqual(expected);
  });
});

describe('detectIdentityFields: patronymic', () => {
  it.each([["Ім'я по батькові"], ['По-батькові'], ['Отчество']])(
    '%s is a patronymic match and never a first name',
    (title) => {
      expect(isPatronymicMatch(title)).toBe(true);
      expect(detectIdentityFields(['Прізвище', title]).name).toEqual({
        mode: 'single',
        question: 'Прізвище',
        partial: true,
      });
      expect(detectIdentityFields(['Прізвище', title, "Ім'я"]).name).toEqual({
        mode: 'split',
        surname: 'Прізвище',
        firstName: "Ім'я",
        patronymic: title,
      });
    },
  );

  it.each([["Прізвище, ім'я, по батькові"], ["ПІБ (прізвище, ім'я, по батькові)"]])(
    'keeps %s as a single full-name question',
    (title) => {
      expect(detectIdentityFields([title, 'По батькові', 'Група'])).toEqual({
        name: single(title),
        group: 'Група',
      });
    },
  );

  it('takes the first patronymic match in Form order', () => {
    expect(detectIdentityFields(['Отчество', 'Прізвище', "Ім'я", 'По батькові']).name).toEqual({
      mode: 'split',
      surname: 'Прізвище',
      firstName: "Ім'я",
      patronymic: 'Отчество',
    });
  });

  it('never chooses a patronymic match as the Group, even when it mentions the Group', () => {
    expect(detectIdentityFields(['Прізвище', "Ім'я", 'По батькові та група'])).toEqual({
      name: {
        mode: 'split',
        surname: 'Прізвище',
        firstName: "Ім'я",
        patronymic: 'По батькові та група',
      },
      group: null,
    });
    expect(detectIdentityFields(['ПІБ', 'По батькові та група', 'Група'])).toEqual({
      name: single('ПІБ'),
      group: 'Група',
    });
    expect(detectIdentityFields(['ПІБ', 'По батькові та група']).group).toBeNull();
  });

  it('assigns no patronymic in single, partial or no-name detections', () => {
    expect(detectIdentityFields(['ПІБ', 'По батькові']).name).toEqual(single('ПІБ'));
    expect(detectIdentityFields(['Прізвище', 'По батькові']).name).toEqual({
      mode: 'single',
      question: 'Прізвище',
      partial: true,
    });
    expect(detectIdentityFields(["Ім'я", 'Отчество']).name).toEqual({
      mode: 'single',
      question: "Ім'я",
      partial: true,
    });
    expect(detectIdentityFields(['По батькові', 'Група'])).toEqual({
      name: null,
      group: 'Група',
    });
  });

  it('drops an excluded patronymic title from every role', () => {
    expect(
      detectIdentityFields(['Прізвище', "Ім'я", 'По батькові', 'Отчество'], new Set(['По батькові'])).name,
    ).toEqual({
      mode: 'split',
      surname: 'Прізвище',
      firstName: "Ім'я",
      patronymic: 'Отчество',
    });
    expect(
      detectIdentityFields(['Прізвище', "Ім'я", 'По батькові та група'], new Set(['По батькові та група'])),
    ).toEqual({
      name: {
        mode: 'split',
        surname: 'Прізвище',
        firstName: "Ім'я",
        patronymic: null,
      },
      group: null,
    });
  });
});

describe('isPatronymicMatch', () => {
  it.each([
    ['ПІБ', false],
    ["Прізвище, ім'я, по батькові", false],
    ['Прізвище', false],
    ['Прізвище по батькові', false],
    ["Ім'я", false],
    ['Група', false],
    ['По батькові', true],
    ['По-батькові', true],
    ["Ім'я по батькові", true],
    ['Отчество', true],
    ['Patronymic', true],
  ])('%s → %s', (title, expected) => {
    expect(isPatronymicMatch(title)).toBe(expected);
  });
});
