import type { ReactNode } from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

type EmptyStateProps = {
  icon: LucideIcon;
  text: string;
  link?: { href: string; label: string };
};

export function EmptyState({ icon: Icon, text, link }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
      <Icon aria-hidden="true" className="size-8 text-muted-foreground" />
      <p className="text-muted-foreground">{text}</p>
      {link ? (
        <Button asChild variant="outline">
          <Link href={link.href}>{link.label}</Link>
        </Button>
      ) : null}
    </div>
  );
}

type PageHeaderProps = {
  title: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <div className="section-heading mb-6 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere lg:text-3xl">
        {title}
      </h1>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:w-full">{actions}</div>
      ) : null}
    </div>
  );
}
