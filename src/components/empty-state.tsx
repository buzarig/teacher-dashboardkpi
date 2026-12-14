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
