import type { ReactNode } from 'react';

type PageHeaderProps = {
  title: ReactNode;
  /** Buttons or links shown next to the title. */
  actions?: ReactNode;
};

export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <div className="section-heading mb-6 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere lg:text-3xl">{title}</h1>
      {actions ? <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:w-full">{actions}</div> : null}
    </div>
  );
}
