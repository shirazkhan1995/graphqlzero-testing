import { expect } from '@playwright/test';

export const idsOf = (page: { data: { id: string }[] }): string[] => page.data.map((item) => item.id);

/** Fails if two pages share an item — the classic off-by-one paging bug. */
export function expectDisjoint(a: string[], b: string[]): void {
    const overlap = a.filter((id) => b.includes(id));
    expect(overlap, `pages overlap on ids: ${overlap.join(', ')}`).toHaveLength(0);
}

/** Fails if numeric ids are not ordered as requested. */
export function expectSorted(ids: string[], order: 'ASC' | 'DESC'): void {
    const actual = ids.map(Number);
    const expected = [...actual].sort((a, b) => (order === 'ASC' ? a - b : b - a));
    expect(actual, `ids are not sorted ${order}`).toEqual(expected);
}

export const lastPageFor = (totalCount: number, limit: number): number => Math.ceil(totalCount / limit);
