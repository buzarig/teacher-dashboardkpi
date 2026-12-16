import { PaperArt } from '@/components/paper-art';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { getSession } from '@/lib/auth/dal';
import { uk } from '@/messages/uk';

export default async function LoginPage() {
  if (await getSession()) redirect('/students');

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-[420px] overflow-hidden pt-0 pb-8">
        <CardHeader className="login-heading" data-paper="0">
          <PaperArt variant={0} />
          <h1 className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere lg:text-3xl">{uk.app.title}</h1>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
