import type { Answer } from '@/lib/db/schema';
import { answerDisplay } from '@/lib/domain/normalize';

type AnswersListProps = {
  /** The Answers of one Submission, in the order received. */
  answers: readonly Answer[];
};

/**
 * The Answers of one Submission as a description list: exactly the questions present in that
 * Submission, in the order received (Requirement 13.4). Multi-value Answers are joined with "; ".
 */
export function AnswersList({ answers }: AnswersListProps) {
  return (
    <dl className="flex flex-col gap-3">
      {answers.map((answer) => (
        <div key={answer.q} className="grid grid-cols-1 gap-x-6 gap-y-0.5 sm:grid-cols-[16rem_minmax(0,1fr)]">
          <dt className="text-sm font-medium break-words text-muted-foreground">{answer.q}</dt>
          <dd className="max-w-[75ch] whitespace-pre-wrap wrap-anywhere">{answerDisplay(answer.a)}</dd>
        </div>
      ))}
    </dl>
  );
}
