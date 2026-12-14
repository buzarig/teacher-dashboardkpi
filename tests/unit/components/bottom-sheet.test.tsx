// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { uk } from '@/messages/uk';

// Below 640 px every dialog is a full-width bottom sheet with a scrolling body and pinned
// actions; from 640 px it is the centred dialog (Requirement 26.4). jsdom has no media queries,
// so the classes for both layouts are asserted.

afterEach(cleanup);

// The test texts are data, not UI strings.
const OPEN = 'open';
const TITLE = 'title';

const NARROW_SHEET_CLASSES = [
  'fixed',
  'inset-x-0',
  'bottom-0',
  'top-auto',
  'w-full',
  'max-w-none',
  'translate-x-0',
  'translate-y-0',
  'rounded-t-lg',
  'rounded-b-none',
  'border-t',
  'max-h-[calc(100dvh-2rem)]',
  'overflow-y-auto',
  'overscroll-contain',
  'p-4',
  'pb-[max(1rem,env(safe-area-inset-bottom))]',
  'max-sm:data-[state=open]:slide-in-from-bottom',
  'max-sm:data-[state=closed]:slide-out-to-bottom',
];

const CENTRED_DIALOG_CLASSES = [
  'sm:top-1/2',
  'sm:left-1/2',
  'sm:-translate-1/2',
  'sm:rounded-lg',
  'sm:data-[state=open]:fade-in-0',
  'sm:data-[state=open]:zoom-in-95',
  'sm:data-[state=closed]:fade-out-0',
  'sm:data-[state=closed]:zoom-out-95',
];

const STICKY_FOOTER_CLASSES = [
  'flex-col-reverse',
  'max-sm:sticky',
  'max-sm:bottom-0',
  'max-sm:-mx-4',
  'max-sm:-mb-4',
  'max-sm:px-4',
  'max-sm:py-3',
  'max-sm:bg-popover',
  'max-sm:border-t',
];

function TestDialog() {
  return (
    <Dialog>
      <DialogTrigger>{OPEN}</DialogTrigger>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle>{TITLE}</DialogTitle>
        <DialogFooter>
          <DialogClose>{uk.common.cancel}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TestAlertDialog() {
  return (
    <AlertDialog>
      <AlertDialogTrigger>{OPEN}</AlertDialogTrigger>
      <AlertDialogContent aria-describedby={undefined}>
        <AlertDialogTitle>{TITLE}</AlertDialogTitle>
        <AlertDialogFooter>
          <AlertDialogCancel>{uk.common.cancel}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function openFromTrigger() {
  const trigger = screen.getByRole('button', { name: OPEN });
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
}

function expectClasses(element: Element, classes: string[]) {
  for (const name of classes) expect(element.classList).toContain(name);
}

describe.each([
  { name: 'Dialog', role: 'dialog', slot: 'dialog', Component: TestDialog },
  { name: 'AlertDialog', role: 'alertdialog', slot: 'alert-dialog', Component: TestAlertDialog },
])('$name as a bottom sheet on narrow screens', ({ role, slot, Component }) => {
  it('renders the content with the narrow bottom-sheet and the centred-dialog classes', () => {
    render(<Component />);
    openFromTrigger();

    const content = screen.getByRole(role, { name: TITLE });
    expect(content.getAttribute('data-slot')).toBe(`${slot}-content`);
    expectClasses(content, NARROW_SHEET_CLASSES);
    expectClasses(content, CENTRED_DIALOG_CLASSES);
  });

  it('renders a footer pinned to the bottom of the sheet on narrow screens', () => {
    render(<Component />);
    openFromTrigger();

    const footer = screen
      .getByRole(role, { name: TITLE })
      .querySelector(`[data-slot="${slot}-footer"]`);
    expect(footer).not.toBeNull();
    expectClasses(footer as Element, STICKY_FOOTER_CLASSES);
  });

  it('closes on Escape and returns focus to the trigger', () => {
    render(<Component />);
    const trigger = openFromTrigger();
    expect(screen.getByRole(role, { name: TITLE }).contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    expect(screen.queryByRole(role)).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
