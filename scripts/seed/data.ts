// Static content of the demo dataset (`npm run seed`). Seed data only: no logic.

/** `gender` is the grammatical gender of the first name, matched by the patronymic. */
export type SeedIdentity = { fullName: string; group: string; gender: 'f' | 'm' };

export type SeedData = typeof SEED_DATA;

/** Question titles of the seed Form. */
export const Q = {
  fullName: 'ПІБ',
  group: 'Група',
  labNumber: 'Номер лабораторної',
  repository: 'Посилання на репозиторій',
  wentWell: 'Що вдалося?',
  difficult: 'Що було складно?',
  tools: 'Використані інструменти',
} as const;

/** Monday of week 1, 09:00 in Kyiv. */
const START = '2026-09-07T06:00:00.000Z';

const GROUPS = {
  it21: 'ІТ-21',
  it22: 'ІТ-22',
  kn31: 'КН-31',
} as const;

export const SEED_DATA = {
  form: {
    googleFormId: 'seed-demo-form',
    editorUrl: 'https://docs.google.com/forms/d/seed-demo-form/edit',
    title: 'Лабораторні роботи (демо)',
    fullNameQuestion: Q.fullName,
    groupQuestion: Q.group,
  },

  /** Week 1 starts here; one lab per week. */
  start: START,
  weeks: 10,

  /** Questions of weeks 1–5. */
  questionsEarly: [Q.fullName, Q.group, Q.labNumber, Q.wentWell, Q.difficult],
  /** Questions of weeks 6–10: a repository link and a checkbox question were added. */
  questionsLate: [Q.fullName, Q.group, Q.labNumber, Q.repository, Q.wentWell, Q.difficult, Q.tools],
  /** The first week that uses `questionsLate`. */
  lateFromWeek: 6,

  groups: [GROUPS.it21, GROUPS.it22, GROUPS.kn31],

  /** Typed variants of the Group names; each normalizes to its Group. */
  groupVariants: {
    [GROUPS.it21]: ['IT-21', 'іт 21'],
    [GROUPS.kn31]: ['КН31'],
  } as Record<string, readonly string[]>,

  /** 60 base identities: 20 per Group. */
  students: [
    // ІТ-21
    { fullName: 'Коваленко Марія Олександрівна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Шевченко Андрій Миколайович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Ґонта Олексій Петрович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Бондар Марʼяна Олегівна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Ткаченко Ірина Петрівна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Кравчук Дмитро Сергійович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Олійник Софія Андріївна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Мельник Богдан Іванович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Лисенко Анастасія Вікторівна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Руденко Максим Олегович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Савчук Вікторія Юріївна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Поліщук Євген Васильович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Марченко Юлія Сергіївна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Мороз Тарас Богданович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Литвиненко Олена Миколаївна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Гончаренко Назар Ігорович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Кузьменко Дарина Олександрівна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Павленко Артем Валентинович', group: GROUPS.it21, gender: 'm' },
    { fullName: 'Ярошенко Ївга Степанівна', group: GROUPS.it21, gender: 'f' },
    { fullName: 'Захарченко Ігор Анатолійович', group: GROUPS.it21, gender: 'm' },
    // ІТ-22
    { fullName: 'Бойко Катерина Василівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Ковальчук Олег Романович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Ґудзь Валерія Ігорівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Сабадаш Вʼячеслав Євгенович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Іваненко Христина Ярославівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Шевчук Роман Володимирович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Петренко Аліна Дмитрівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Кириленко Владислав Олексійович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Остапенко Злата Тарасівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Демченко Ярослав Павлович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Сидоренко Ілля Андрійович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Василенко Єлизавета Григорівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Пономаренко Данило Віталійович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Харченко Мирослава Остапівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Федоренко Остап Миронович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Гаврилюк Соломія Тарасівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Костенко Євгенія Олегівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Ступак Матвій Кирилович', group: GROUPS.it22, gender: 'm' },
    { fullName: 'Дорошенко Їсидора Михайлівна', group: GROUPS.it22, gender: 'f' },
    { fullName: 'Нестеренко Святослав Юрійович', group: GROUPS.it22, gender: 'm' },
    // КН-31
    { fullName: 'Романюк Оксана Степанівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Клименко Віталій Петрович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Ґалаґан Тетяна Іванівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Пʼятничук Дем’ян Остапович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Мазур Наталія Вікторівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Вовк Степан Григорович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Тимошенко Яна Сергіївна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Зінченко Олександр Євгенович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Левченко Діана Романівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Гуменюк Михайло Ярославович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Семенко Любов Іванівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Яковенко Єгор Денисович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Остапчук Галина Федорівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Білик Кирило Анатолійович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Довженко Ангеліна Максимівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Приходько Володимир Миколайович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Чорновол Ліля Богданівна', group: GROUPS.kn31, gender: 'f' },
    { fullName: 'Кучер Ростислав Олексійович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Їжак Орест Васильович', group: GROUPS.kn31, gender: 'm' },
    { fullName: 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна', group: GROUPS.kn31, gender: 'f' },
  ] satisfies SeedIdentity[],

  /** Indexes into `students`: these 12 submit 2 or 3 times, everyone else once. */
  repeatStudents: [0, 1, 4, 7, 12, 20, 24, 29, 35, 40, 45, 52],

  /** Typo duplicates: each `variant` is submitted once next to its base identity, giving two Students. */
  typoPairs: [
    // Latin "i" in the first name; names are not look-alike-mapped.
    {
      base: { fullName: 'Коваленко Марія Олександрівна', group: GROUPS.it21, gender: 'f' },
      variant: 'Коваленко Марiя Олександрівна',
    },
    // Swapped order.
    {
      base: { fullName: 'Шевченко Андрій Миколайович', group: GROUPS.it21, gender: 'm' },
      variant: 'Андрій Миколайович Шевченко',
    },
    // Patronymic missing; two Students because the seed Form is single mode.
    { base: { fullName: 'Ткаченко Ірина Петрівна', group: GROUPS.it21, gender: 'f' }, variant: 'Ткаченко Ірина' },
  ] satisfies { base: SeedIdentity; variant: string }[],

  /** Two Unmatched Submissions: the full-name or the Group Answer is left empty. */
  unmatched: [
    { fullName: null, group: GROUPS.it22 },
    { fullName: 'Лук’яненко Петро Іванович', group: null },
  ] as { fullName: string | null; group: string | null }[],

  /** Teacher Notes on three Students. */
  teacherNotes: [
    {
      student: { fullName: 'Коваленко Марія Олександрівна', group: GROUPS.it21 },
      body: 'Сильна в алгоритмах. Запропонувати участь в олімпіаді.',
    },
    {
      student: { fullName: 'Сабадаш Вʼячеслав Євгенович', group: GROUPS.it22 },
      body: 'Пропустив два заняття через хворобу, лабораторні 3–4 здасть пізніше.',
    },
    {
      student: { fullName: 'Пʼятничук Дем’ян Остапович', group: GROUPS.kn31 },
      body: 'Добре пояснює іншим. Можна призначити старостою команди на проєкті.',
    },
  ] satisfies { student: Pick<SeedIdentity, 'fullName' | 'group'>; body: string }[],

  wentWell: [
    'Усе запрацювало з першого разу.',
    'Розібрався з рекурсією.',
    'Написала тести до всіх функцій.',
    'Вдалося оптимізувати алгоритм.',
    'Зрозумів, як працюють вказівники.',
    'Зробила інтерфейс зручнішим, ніж у прикладі.',
    'Все, крім додаткового завдання.',
    'Налаштував збірку проєкту.',
  ],

  difficult: [
    'Нічого особливо складного.',
    'Довго шукав помилку в циклі.',
    'Не вистачило часу на додаткове завдання.',
    'Важко було зрозуміти умову.',
    'Проблеми з налаштуванням середовища.',
    'Робота з файлами.',
    'Оформлення звіту.',
  ],

  tools: ['VS Code', 'Git', 'GitHub', 'IntelliJ IDEA', 'Docker', 'Postman', 'Figma'],
};
