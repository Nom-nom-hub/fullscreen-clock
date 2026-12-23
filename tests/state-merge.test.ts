import { describe, expect, it } from 'vitest';
import { threeWayMerge } from '../src/services/stateMerge';

describe('threeWayMerge keeps local edits made during a stale save', () => {
  it('merges keyed design arrays from both sides', () => {
    const base = { designs: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };
    const local = { designs: [{ id: 'a', name: 'A local' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C local' }] };
    const remote = { designs: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'd', name: 'D remote' }] };
    const merged = threeWayMerge(base, local, remote) as { designs: Array<{ id: string; name: string }> };
    expect(merged.designs.map((d) => d.id)).toEqual(['a', 'b', 'd', 'c']);
    expect(merged.designs.find((d) => d.id === 'a')?.name).toBe('A local');
    expect(merged.designs.find((d) => d.id === 'd')?.name).toBe('D remote');
  });

  it('unions favorite string lists without duplicates', () => {
    const merged = threeWayMerge(
      { favorites: ['a'] },
      { favorites: ['a', 'b'] },
      { favorites: ['a', 'c'] }
    ) as { favorites: string[] };
    expect(merged.favorites).toEqual(['a', 'c', 'b']);
  });

  it('merges nested settings changes from different windows', () => {
    const base = { settings: { theme: 'dark', time: { hourCycle: '12h' }, backups: { auto: true } } };
    const local = { settings: { theme: 'light', time: { hourCycle: '12h' }, backups: { auto: true } } };
    const remote = { settings: { theme: 'dark', time: { hourCycle: '24h' }, backups: { auto: true } } };
    const merged = threeWayMerge(base, local, remote) as { settings: { theme: string; time: { hourCycle: string } } };
    expect(merged.settings.theme).toBe('light');
    expect(merged.settings.time.hourCycle).toBe('24h');
  });

  it('keeps a remotely edited item when the local side deleted it, and vice versa', () => {
    const remoteEdited = threeWayMerge(
      { designs: [{ id: 'a', name: 'A' }] },
      { designs: [] },
      { designs: [{ id: 'a', name: 'A remote' }] }
    ) as { designs: Array<{ name: string }> };
    expect(remoteEdited.designs.map((d) => d.name)).toEqual(['A remote']);

    const localEdited = threeWayMerge(
      { designs: [{ id: 'a', name: 'A' }] },
      { designs: [{ id: 'a', name: 'A local' }] },
      { designs: [] }
    ) as { designs: Array<{ name: string }> };
    expect(localEdited.designs.map((d) => d.name)).toEqual(['A local']);
  });

  it('returns the newer remote snapshot when the local state did not change', () => {
    const base = { designs: [{ id: 'a' }], revision: 1 };
    const remote = { designs: [{ id: 'a' }, { id: 'b' }], revision: 2 };
    expect(threeWayMerge(base, base, remote)).toEqual(remote);
  });
});
