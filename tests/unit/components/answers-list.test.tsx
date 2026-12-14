// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AnswersList } from '@/components/answers-list';
import type { Answer } from '@/lib/db/schema';

afterEach(cleanup);

describe('AnswersList', () => {
  it('shows the Answers in the order received, not sorted', () => {
    const answers: Answer[] = [
      { q: 'ПІБ', a: 'Іваненко Олена' },
      { q: 'Група', a: 'ІТ-22' },
      { q: 'Посилання на репозиторій', a: 'https://github.com/example/lab3' },
      { q: 'Анкета', a: 'так', itemId: 7 },
    ];
    const { container } = render(<AnswersList answers={answers} />);

    const terms = [...container.querySelectorAll('dt')].map((dt) => dt.textContent);
    const values = [...container.querySelectorAll('dd')].map((dd) => dd.textContent);
    expect(terms).toEqual(['ПІБ', 'Група', 'Посилання на репозиторій', 'Анкета']);
    expect(values).toEqual(['Іваненко Олена', 'ІТ-22', 'https://github.com/example/lab3', 'так']);
  });

  it('joins multi-value Answers with "; "', () => {
    render(<AnswersList answers={[{ q: 'Використані інструменти', a: ['Git', 'Docker', 'Node.js'] }]} />);

    expect(screen.getByText('Git; Docker; Node.js').tagName).toBe('DD');
  });

  it('renders only the questions present in the Submission', () => {
    const { container } = render(
      <AnswersList
        answers={[
          { q: 'ПІБ', a: 'Коваль Ірина' },
          { q: 'Група', a: 'КН-31' },
        ]}
      />,
    );

    expect(container.querySelectorAll('dt')).toHaveLength(2);
    expect(screen.queryByText('Посилання на репозиторій')).toBeNull();
  });

  it('keeps line breaks of long Answers', () => {
    render(<AnswersList answers={[{ q: 'Коментар', a: 'Перший рядок\nДругий рядок' }]} />);

    const value = screen.getByText(/Перший рядок/);
    expect(value.tagName).toBe('DD');
    expect(value.textContent).toBe('Перший рядок\nДругий рядок');
    expect(value.classList.contains('whitespace-pre-wrap')).toBe(true);
  });
});
