// Ukrainian plural forms. Kept free of imports so the dictionary can use it
// without creating a cycle with format.ts.

const rules = new Intl.PluralRules('uk');

/**
 * Picks the Ukrainian plural form for `n`: `[one, few, many]`,
 * e.g. `[minute-one, minute-few, minute-many]` for 1 / 2 / 5.
 */
export function plural(n: number, forms: readonly [one: string, few: string, many: string]): string {
  const [one, few, many] = forms;
  switch (rules.select(n)) {
    case 'one':
      return one;
    case 'few':
      return few;
    case 'many':
      return many;
    default:
      // 'other' covers fractional numbers, which take the same form as 'few'.
      return few;
  }
}
