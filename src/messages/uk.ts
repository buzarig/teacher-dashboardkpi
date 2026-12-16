const rules = new Intl.PluralRules('uk');

export function plural(count: number, forms: readonly [string, string, string]): string {
  const [one, few, many] = forms;
  const form = rules.select(count);
  if (form === 'one') return one;
  if (form === 'many') return many;
  return few;
}

export const uk = {
  app: { title: 'Кабінет викладача' },
  nav: {
    students: 'Студенти',
    groups: 'Групи',
    forms: 'Форми',
    unmatched: 'Нерозпізнані подання',
    logout: 'Вийти',
    menu: 'Навігація',
    main: 'Головна навігація',
    openMenu: 'Відкрити меню',
    formErrors: 'Є форми з помилками синхронізації',
    unmatchedCount: (n: number, formatted: string) => `, ${formatted}`,
    syncStatus: 'Стан синхронізації',
  },
  theme: { label: 'Тема оформлення', light: 'Світла', dark: 'Темна', system: 'Системна' },
  common: {
    close: 'Закрити',
    cancel: 'Скасувати',
    save: 'Зберегти',
    saved: 'Збережено',
    retry: 'Спробувати ще раз',
    loading: 'Завантаження…',
    notifications: 'Сповіщення',
    search: 'Пошук',
    searchHint: 'Введіть запит для пошуку',
    notFound: 'Сторінку не знайдено',
    toStudents: 'До списку студентів',
  },
  auth: {
    password: 'Пароль',
    submit: 'Увійти',
    wrongPassword: 'Неправильний пароль.',
    notConfigured: 'Пароль не налаштовано. Задайте ADMIN_PASSWORD у Vercel і повторіть розгортання.',
    blocked: (min: number) =>
      `Вхід тимчасово заблоковано. Спробуйте через ${min} ${plural(min, ['хвилину', 'хвилини', 'хвилин'])}.`,
  },
  relative: {
    justNow: 'щойно',
    minutes: (n: number) => `${n} хв тому`,
    hours: (n: number) => `${n} год тому`,
    days: (n: number) => `${n} дн. тому`,
  },
  sync: {
    never: 'Синхронізація ще не запускалась',
    lastSync: (relative: string) => `Остання синхронізація: ${relative}`,
    stale: 'Синхронізації немає понад 2 години',
    normalHint: 'Коли нових подань немає, скрипт звертається до застосунку раз на годину — це нормально.',
    howToInstall: 'Як встановити скрипт',
    whatToDo: 'Що робити',
  },
  forms: {
    title: 'Форми',
    connect: {
      label: 'Посилання на форму (з адресного рядка в режимі редагування)',
      placeholder: 'https://docs.google.com/forms/d/…/edit',
      submit: 'Підключити',
    },
    errors: {
      responderLink:
        'Це посилання для студентів, за яким заповнюють форму. Потрібне посилання редагування: це адреса в адресному рядку браузера, коли форму відкрито для редагування в Google Forms.',
      notFormLink:
        'Це не посилання на Google Форму. Вставте посилання редагування форми, наприклад https://docs.google.com/forms/d/…/edit.',
    },
    alreadyConnected: 'Цю форму вже підключено.',
    waitingFirstSync: 'Очікує першої синхронізації',
    openInGoogleForms: 'Відкрити в Google Forms',
    opensInNewTab: '(відкривається в новій вкладці)',
    formId: 'ID форми:',
    connected: 'підключена',
    disconnected: 'відключена',
    submissions: (n: number, formatted: string) =>
      `${formatted} ${plural(n, ['подання', 'подання', 'подань'])}`,
    latestSubmission: 'Останнє подання:',
    settings: 'Налаштування',
    disconnect: 'Відключити',
    disconnectConfirm: {
      title: 'Відключити форму?',
      description:
        'Скрипт перестане синхронізувати цю форму. Усі збережені подання, налаштування та досьє студентів залишаться без змін. Щоб підключити форму знову, вставте її посилання ще раз.',
    },
    warnings: {
      nameMissing: 'Не визначено питання з ПІБ.',
      groupMissing: 'Не визначено питання з групою.',
      namePartial: 'Знайдено лише прізвище або лише ім’я, тому ПІБ може бути неповним.',
      questionGone:
        'Питання, вибраного для ПІБ або групи, більше немає у формі. Раніше збережені подання розпізнаються як і раніше.',
    },
    syncErrors: {
      title: 'Помилка синхронізації',
      cannotOpenForm:
        'Не вдалося відкрити форму. Ваш обліковий запис Google має мати право редагувати цю форму.',
      general: 'Під час синхронізації цієї форми сталася помилка. Якщо вона повторюється, перевірте скрипт у Google Apps Script.',
      technicalDetails: 'Технічні деталі:',
    },
    empty: {
      title: 'Підключіть першу форму',
      steps: [
        'Відкрийте форму в Google Forms у режимі редагування.',
        'Скопіюйте адресу з адресного рядка браузера.',
        'Вставте її в поле вище й натисніть «Підключити».',
      ],
    },
    list: 'Підключені та відключені форми',
    delays:
      'Синхронізуються лише форми, які ваш обліковий запис Google може редагувати. Нові подання з’являються протягом приблизно 10 хвилин. Підключення чи відключення форми діє протягом години — або одразу після ручного запуску скрипту.',
    connectedNotice:
      'Форму підключено. Скрипт почне її синхронізувати протягом години. Щоб почати одразу, відкрийте свій проєкт на script.google.com, виберіть функцію syncNow і натисніть «Виконати».',
    disconnectedNotice:
      'Форму відключено. Нові подання з неї більше не зберігаються. Скрипт перестане її відкривати протягом години (або одразу після запуску syncNow).',
    syncSetup: {
      title: 'Налаштування синхронізації',
      secret: {
        ok: 'SYNC_SECRET задано.',
        missing: 'SYNC_SECRET не задано. Без нього синхронізація не працює. Згенеруйте ключ нижче.',
        tooShort: 'SYNC_SECRET закороткий: потрібно щонайменше 32 символи. Згенеруйте новий ключ нижче.',
      },
      scriptOutdated: 'Оновіть скрипт синхронізації',
      scriptOutdatedHint: 'Встановлено застарілу версію скрипту. Замініть його код новим файлом Sync.gs із репозиторію.',
      generate: 'Згенерувати ключ',
      generatedLabel: 'Новий ключ',
      copy: 'Копіювати',
      copied: 'Скопійовано',
      copyFailed: 'Не вдалося скопіювати. Виділіть ключ і скопіюйте його вручну.',
      steps: [
        'Вставте ключ у Vercel: Settings → Environment Variables → змінна SYNC_SECRET. Потім виконайте Redeploy.',
        'Вставте той самий ключ у скрипт: Project Settings → Script Properties → властивість SYNC_SECRET.',
      ],
      sameValue: 'Значення має бути однаковим в обох місцях.',
      logoutNote: 'Після зміни ключа потрібно буде увійти знову.',
      howToInstall: 'Як встановити',
    },
  },
  formSettings: {
    identityFields: 'Поля ідентифікації',
    nameMode: {
      legend: 'ПІБ студента',
      single: 'ПІБ одним питанням',
      split: "Прізвище та ім'я окремо",
    },
    fullNameQuestion: 'Питання з ПІБ',
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: 'По батькові',
    optional: "(необов'язково)",
    groupQuestion: 'Питання з групою',
    unset: '— не задано —',
    reset: 'Повернути автовизначення',
    confirm: {
      title: 'Зіставити подання повторно?',
      description: (n: number, formatted: string) =>
        `Буде повторно зіставлено ${formatted} ${plural(n, ['подання', 'подання', 'подань'])} цієї форми`,
      save: 'Зберегти й зіставити',
      reset: 'Повернути автовизначення',
      rematch: 'Зіставити повторно',
    },
    banner: (n: number, formatted: string) =>
      `Поля ідентифікації визначено автоматично. ${formatted} ${plural(n, [
        'нерозпізнане подання',
        'нерозпізнані подання',
        'нерозпізнаних подань',
      ])} можна зіставити повторно`,
    rematch: 'Зіставити повторно',
    questions: 'Питання форми',
    noQuestions: "Питання з'являться після першої синхронізації форми.",
    patronymicHint: {
      text: (title: string) =>
        `У формі є питання «${title}», яке зараз не використовується. Його можна показувати в ПІБ студентів як по батькові.`,
      action: 'Використовувати як «По батькові»',
    },
  },
  identity: {
    errors: {
      splitIncomplete: "Оберіть обидва питання — прізвище та ім'я — або жодного",
      duplicateRole: 'Одне питання не можна обрати для двох полів',
      patronymicWithoutName: "Питання «По батькові» можна вибрати лише разом із питаннями «Прізвище» та «Ім'я»",
    },
  },
  students: {
    title: 'Студенти',
    total: 'Студентів',
    groups: 'Груп',
    export: 'Експорт .xlsx',
    searchLabel: 'Пошук за ПІБ',
    searchPlaceholder: 'Прізвище або ім’я',
    groupLabel: 'Група',
    allGroups: 'Усі групи',
    listLabel: 'Список студентів',
    count: (n: number, formatted: string) =>
      `${formatted} ${plural(n, ['студент', 'студенти', 'студентів'])}`,
    submissions: (n: number, formatted: string) =>
      `${formatted} ${plural(n, ['подання', 'подання', 'подань'])}`,
    columns: {
      fullName: 'ПІБ',
      group: 'Група',
      submissions: 'Подань',
      latestSubmission: 'Останнє подання',
    },
    sort: {
      label: 'Сортування',
      fullNameAsc: 'ПІБ: А–Я',
      fullNameDesc: 'ПІБ: Я–А',
      groupAsc: 'Група: А–Я',
      groupDesc: 'Група: Я–А',
      latestDesc: 'Останнє подання: спершу нові',
      latestAsc: 'Останнє подання: спершу старі',
    },
    card: {
      latest: (date: string) => `Останнє подання: ${date}`,
      none: 'Подань ще немає',
    },
    empty: {
      noStudents: 'Ще немає студентів',
      connectForm: 'Підключіть форму',
      noResults: 'Нічого не знайдено',
      resetFilters: 'Скинути фільтри',
    },
  },
  dossier: {
    back: 'Студенти',
    group: (name: string) => `Група ${name}`,
    submissions: (n: number, formatted: string) =>
      `${formatted} ${plural(n, ['подання', 'подання', 'подань'])}`,
    formerSpellings: (items: readonly string[]) => `Попередні написання: ${items.join(', ')}`,
    alias: (name: string, groupName: string) => `«${name}, ${groupName}»`,
    noSubmissions: 'Подань ще немає',
    disconnected: 'відключена',
    latestSubmission: 'Останнє подання:',
    history: (formatted: string) => `Історія (${formatted})`,
    notFound: 'Студента не знайдено',
  },
  notes: {
    title: 'Нотатка викладача',
  },
  merge: {
    open: "Об'єднати…",
    title: "Об'єднати цього студента з…",
    description:
      'Знайдіть студента за ПІБ у будь-якій групі. Цього студента буде видалено, а його подання перейдуть до вибраного.',
    descriptionSwapped:
      'Знайдіть студента за ПІБ у будь-якій групі. Вибраного студента буде видалено, а його подання перейдуть до цього.',
    swap: 'Залишити цього студента',
    confirm: {
      title: "Об'єднати студентів?",
      removed: (fullName: string, groupName: string) => `Буде видалено студента ${fullName} (група ${groupName}).`,
      kept: (fullName: string, groupName: string) => `Буде збережено студента ${fullName} (група ${groupName}).`,
      moved: (formatted: string) => `Буде переміщено подань: ${formatted}`,
      action: "Об'єднати",
    },
    merged: "Об'єднано",
    errors: {
      sameStudent: "Не можна об'єднати студента з ним самим.",
      stale: 'Одного зі студентів уже немає. Оновіть сторінку.',
    },
  },
  groups: {
    title: 'Групи',
    grid: 'Картки',
    table: 'Таблиця',
    openStudents: (name: string) => `Студенти групи ${name}`,
    list: 'Групи та кількість студентів',
    columns: {
      name: 'Група',
      students: 'Студентів',
      formerNames: 'Попередні назви',
      actions: 'Дії',
    },
    empty: 'Груп ще немає',
    cardStudents: (n: number, formatted: string) =>
      `${formatted} ${plural(n, ['студент', 'студенти', 'студентів'])}`,
    cardFormerNames: (names: string) => `Попередні назви: ${names}`,
    rename: {
      open: 'Перейменувати',
      title: (name: string) => `Перейменувати групу «${name}»`,
      description: "Стару назву буде запам'ятовано: подання з нею й надалі потраплятимуть до цієї групи.",
      label: 'Нова назва',
      submit: 'Перейменувати',
      conflict: (name: string) =>
        `Назва збігається з назвою або попередньою назвою групи «${name}». Замість перейменування об'єднайте групи.`,
      mergeInstead: (name: string) => `Об'єднати з групою «${name}»…`,
    },
    merge: {
      open: "Об'єднати з…",
      title: (name: string) => `Об'єднати групу «${name}» з…`,
      description: 'Виберіть групу, до якої перейдуть усі студенти цієї групи.',
      targetLabel: 'Група, яку буде збережено',
      targetPlaceholder: 'Виберіть групу',
      next: 'Далі',
      confirm: {
        title: "Об'єднати групи?",
        summary: (source: string, target: string) =>
          `Група «${source}» буде видалена, усі її студенти перейдуть до групи «${target}».`,
        moved: (formatted: string) => `Буде переміщено студентів: ${formatted}`,
        autoMerged: (formatted: string) => `З них автоматично об'єднано з наявними: ${formatted}`,
        remembered: (source: string, target: string) =>
          `Назву «${source}» буде запам'ятовано як попередню назву «${target}».`,
        action: "Об'єднати групи",
      },
      merged: "Об'єднано",
    },
    errors: {
      empty: 'Введіть назву групи.',
      sameGroup: "Не можна об'єднати групу з нею самою.",
    },
  },
  unmatched: {
    title: (formatted: string) => `Нерозпізнані подання (${formatted})`,
    list: 'Нерозпізнані подання',
    empty: 'Усі подання розпізнано',
    reasons: {
      fieldsUnset: 'У налаштуваннях форми не визначено питання з ПІБ або групою',
      answerEmpty: 'У поданні не заповнено ПІБ або групу',
    },
    assignToStudent: 'Призначити студенту…',
    assignByIdentity: 'Ввести ПІБ і групу…',
    pickerTitle: 'Призначити подання студенту',
    pickerDescription: 'Знайдіть студента за ПІБ у будь-якій групі.',
    confirm: {
      title: 'Призначити подання студенту?',
      description: (fullName: string, groupName: string) =>
        `Подання буде додано до студента ${fullName} (група ${groupName}).`,
      action: 'Призначити',
    },
    identityTitle: 'Ввести ПІБ і групу',
    identityDescription:
      'Подання буде призначено студенту з цими ПІБ і групою. Якщо такого студента немає, його буде створено.',
    fullName: 'ПІБ',
    group: 'Група',
    submit: 'Призначити',
    assigned: 'Призначено',
    emptyIdentity: 'Заповніть ПІБ і групу.',
  },
  picker: {
    searchLabel: 'Пошук студента за ПІБ',
    searchPlaceholder: 'Прізвище або ім’я',
    empty: 'Нікого не знайдено',
  },
  export: {
    sheetNoData: 'Немає даних',
    noDataMessage: 'Ще немає жодного подання для експорту.',
    sheetFallback: 'Аркуш',
    fileName: (date: string) => `Результати-${date}.xlsx`,
    columns: { fullName: 'ПІБ', group: 'Група', submittedAt: 'Дата і час подання' },
  },
  errors: {
    generic: 'Щось пішло не так. Спробуйте ще раз.',
    stale: 'Дані змінилися. Оновіть сторінку.',
  },
} as const;

export type Messages = typeof uk;
