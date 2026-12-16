import type { Answer } from '@/lib/db/schema';
import { answerDisplay } from '@/lib/domain/normalize';

type AnswersListProps = {
  answers: readonly Answer[];
};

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
