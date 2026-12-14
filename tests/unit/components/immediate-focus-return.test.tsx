// @vitest-environment jsdom
import { useRef, useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { uk } from '@/messages/uk';

// Focus goes back to the opener when closing starts, not after the exit animation (Requirement
// 24.6). Every assertion runs right after the event, inside the same act() as the state change, so
// a focus move scheduled for later would not count.

afterEach(cleanup);

// The test texts are data, not UI strings.
const OPEN = 'open';
const TITLE = 'title';

function TriggeredDialog({ returnFocus }: { returnFocus?: boolean }) {
  return (
    <Dialog returnFocus={returnFocus}>
      <DialogTrigger>{OPEN}</DialogTrigger>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle>{TITLE}</DialogTitle>
        <DialogClose>{uk.common.cancel}</DialogClose>
      </DialogContent>
    </Dialog>
  );
}

function openDialog() {
  const trigger = screen.getByRole('button', { name: OPEN });
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
}

describe('immediate focus return', () => {
  it('moves focus inside a Dialog opened from its trigger', () => {
    render(<TriggeredDialog />);
    openDialog();

    const dialog = screen.getByRole('dialog', { name: TITLE });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('returns focus to the trigger as soon as Escape closes the Dialog', () => {
    render(<TriggeredDialog />);
    const trigger = openDialog();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('returns focus to the trigger as soon as the Cancel button closes the Dialog', () => {
    render(<TriggeredDialog />);
    const trigger = openDialog();

    fireEvent.click(screen.getByRole('button', { name: uk.common.cancel }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('leaves focus alone with returnFocus false', () => {
    render(<TriggeredDialog returnFocus={false} />);
    const trigger = openDialog();

    fireEvent.click(screen.getByRole('button', { name: uk.common.cancel }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(trigger);
  });

  it('focuses the returnFocusRef element when a ConfirmDialog closes', () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      const returnRef = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" ref={returnRef}>
            {TITLE}
          </button>
          <button type="button" onClick={() => setOpen(true)}>
            {OPEN}
          </button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title={TITLE}
            actionLabel={uk.common.save}
            pending={false}
            onConfirm={() => setOpen(false)}
            returnFocusRef={returnRef}
          />
        </>
      );
    }
    render(<Harness />);
    openDialog();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: uk.common.cancel }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: TITLE }));
  });
});
