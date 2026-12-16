// @vitest-environment jsdom
import type { ComponentType } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import FormSettingsLoading from '@/app/(app)/forms/[formId]/loading';
import FormsLoading from '@/app/(app)/forms/loading';
import GroupsLoading from '@/app/(app)/groups/loading';
import DossierLoading from '@/app/(app)/students/[studentId]/loading';
import StudentsLoading from '@/app/(app)/students/loading';
import UnmatchedLoading from '@/app/(app)/unmatched/loading';
import { uk } from '@/messages/uk';

// Each loading state reserves the boxes of its loaded page at every breakpoint, so replacing the
// skeleton causes no layout shift (Requirements 23.7, 24.7). jsdom has no media queries, so the
// classes of both layouts are asserted.

afterEach(cleanup);

const LOADING: [string, ComponentType][] = [
  ['Students', StudentsLoading],
  ['Groups', GroupsLoading],
  ['Dossier', DossierLoading],
  ['Forms', FormsLoading],
  ['Form settings', FormSettingsLoading],
  ['Unmatched', UnmatchedLoading],
];

describe('Groups loading state', () => {
  it('reserves the default responsive card grid', () => {
    const { container } = render(<GroupsLoading />);
    expect(container.querySelectorAll('.group-grid > [data-slot="skeleton"]')).toHaveLength(3);
  });
});

describe('Students loading state', () => {
  it('reserves space for all three summary figures', () => {
    const { container } = render(<StudentsLoading />);
    expect(container.querySelectorAll('.metrics > [data-slot="skeleton"]')).toHaveLength(3);
  });

  it('renders a table skeleton from sm and card skeletons below it', () => {
    const { container } = render(<StudentsLoading />);
    const table = container.querySelectorAll('.max-sm\\:hidden');
    const cards = container.querySelectorAll('.sm\\:hidden');
    expect([...table].some((el) => el.querySelectorAll('[data-slot="skeleton"]').length > 1)).toBe(true);
    expect([...cards].some((el) => el.querySelectorAll('[data-slot="skeleton"]').length > 1)).toBe(true);
  });
});

describe.each(LOADING)('%s loading state', (_, Loading) => {
  it('renders only skeleton placeholders and the hidden loading label', () => {
    const { container } = render(<Loading />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);

    const labels = root.querySelectorAll('.sr-only');
    expect(labels).toHaveLength(1);
    expect(labels[0]?.textContent).toBe(uk.common.loading);
    expect(root.textContent).toBe(uk.common.loading);

    // Every leaf element is a skeleton, apart from the loading label.
    const leaves = [...root.querySelectorAll('*')].filter((el) => el.children.length === 0 && !el.classList.contains('sr-only'));
    expect(leaves.length).toBeGreaterThan(0);
    for (const leaf of leaves) expect(leaf.getAttribute('data-slot')).toBe('skeleton');
  });

  it('uses the title heights of the type scale', () => {
    const { container } = render(<Loading />);
    const height = Loading === GroupsLoading || Loading === StudentsLoading ? 'lg\\:h-11' : 'lg\\:h-9';
    const title = container.querySelector(`[data-slot="skeleton"].h-8.${height}`);
    expect(title).not.toBeNull();
  });
});
