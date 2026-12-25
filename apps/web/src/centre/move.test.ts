import type { Batch, Person } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { describe, expect, test } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { type Calls, canMove, leave, move, placesOf } from './move.ts';

type Saved = { rev: number; status: Batch['status']; memberIds: string[] };
/** "late": the answer is lost at once, and the call arrives only after the first look. */
type Fault = 'before' | 'after' | 'late' | 'refused' | 'conflict';
const fails = (code: CallFailed['code']) => new CallFailed(code, 'x');

/** Batches as the API keeps them. "faults" are what happens to each saving, one after the other. */
function api(start: Record<string, string[]>, faults: (Fault | undefined)[] = []) {
  const batches: Record<string, Saved> = Object.fromEntries(
    Object.entries(start).map(([id, memberIds]) => [id, { rev: 0, status: 'active' as const, memberIds }]),
  );
  const did: string[] = [];
  let away = 0;
  let late: (() => void) | undefined;
  /** What another manager does between two calls. */
  let meanwhile: (() => void) | undefined;
  const at = (id: string) => {
    const found = batches[id];
    if (!found) throw fails('NOT_FOUND');
    return found;
  };
  const calls: Calls = {
    load: async (id) => {
      if (away > 0) throw fails('UNREACHABLE');
      return { ...at(id) };
    },
    save: async (id, rev, memberIds) => {
      if (away > 0) throw fails('UNREACHABLE');
      did.push(id);
      const fault = faults.shift();
      if (fault === 'conflict') {
        meanwhile?.();
        at(id).rev += 1;
      }
      if (fault === 'refused') throw fails('VALIDATION_FAILED');
      if (fault === 'before') away = 2;
      if (fault === 'late') {
        late = () => {
          batches[id] = { ...at(id), rev: rev + 1, memberIds };
        };
        throw fails('UNREACHABLE');
      }
      if (fault !== 'before') {
        if (at(id).rev !== rev) throw fails('EDIT_CONFLICT');
        batches[id] = { ...at(id), rev: rev + 1, memberIds };
      }
      if (fault === 'after') away = 2;
      if (fault === 'before' || fault === 'after') throw fails('UNREACHABLE');
    },
    wait: async (why) => {
      if (why === 'away') away -= 1;
      else {
        late?.();
        late = undefined;
      }
      return true;
    },
  };
  return {
    calls,
    did,
    cut: () => {
      away = 99;
    },
    between: (change: () => void) => {
      meanwhile = change;
    },
    batch: at,
    members: () => Object.fromEntries(Object.entries(batches).map(([id, { memberIds }]) => [id, memberIds])),
  };
}
const FROM_3_TO_4 = { from: 'b3', to: 'b4' };

describe('moving a trainee', () => {
  test('first into the new batch, then out of the old one, and everybody else stays', async () => {
    const it = api({ b3: ['asha', 'farhan'], b4: ['sana'] });
    expect(await move('asha', FROM_3_TO_4, it.calls)).toBe('moved');
    expect(it.did).toEqual(['b4', 'b3']);
    expect(it.members()).toEqual({ b3: ['farhan'], b4: ['sana', 'asha'] });
  });

  test('somebody in no batch only comes into one', async () => {
    const it = api({ b4: [] });
    expect(await move('asha', { from: undefined, to: 'b4' }, it.calls)).toBe('moved');
    expect(it.members()).toEqual({ b4: ['asha'] });
  });

  test('whatever another manager changed in between stays', async () => {
    const it = api({ b3: ['asha', 'farhan'], b4: ['sana'] }, ['conflict', undefined]);
    it.between(() => it.batch('b4').memberIds.push('pooja'));
    expect(await move('asha', FROM_3_TO_4, it.calls)).toBe('moved');
    expect(it.members()).toEqual({ b3: ['farhan'], b4: ['sana', 'pooja', 'asha'] });
  });

  test('the second step fails: they are in both, and the same step can be done again', async () => {
    const it = api({ b3: ['asha'], b4: [] }, [undefined, 'refused']);
    expect(await move('asha', FROM_3_TO_4, it.calls)).toBe('both');
    expect(it.members()).toEqual({ b3: ['asha'], b4: ['asha'] });
    expect(await leave('asha', 'b3', it.calls)).toBe(true);
    expect(it.members()).toEqual({ b3: [], b4: ['asha'] });
  });

  test('no connection between the two steps: they are in both, and nothing else was sent', async () => {
    const it = api({ b3: ['asha'], b4: [] });
    const { save } = it.calls;
    const cut: Calls = {
      ...it.calls,
      save: async (...sent) => {
        await save(...sent);
        it.cut();
      },
    };
    expect(await move('asha', FROM_3_TO_4, cut)).toBe('both');
    expect(it.did).toEqual(['b4']);
  });

  test('a lost answer: what is said is what happened, for either step', async () => {
    const said = async (faults: (Fault | undefined)[]) => {
      const it = api({ b3: ['asha'], b4: [] }, faults);
      return [await move('asha', FROM_3_TO_4, it.calls), it.members()];
    };
    expect(await said(['before'])).toEqual(['notDone', { b3: ['asha'], b4: [] }]);
    expect(await said(['after'])).toEqual(['moved', { b3: [], b4: ['asha'] }]);
    expect(await said([undefined, 'before'])).toEqual(['both', { b3: ['asha'], b4: ['asha'] }]);
    expect(await said([undefined, 'after'])).toEqual(['moved', { b3: [], b4: ['asha'] }]);
    // One look is not enough.
    expect(await said(['late'])).toEqual(['moved', { b3: [], b4: ['asha'] }]);
    expect(await said([undefined, 'late'])).toEqual(['moved', { b3: [], b4: ['asha'] }]);
  });

  test('nothing is changed if the first step is refused, or cannot be sent', async () => {
    const refused = api({ b3: ['asha'], b4: [] }, ['refused']);
    await expect(move('asha', FROM_3_TO_4, refused.calls)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const away = api({ b3: ['asha'], b4: [] });
    away.cut();
    await expect(move('asha', FROM_3_TO_4, away.calls)).rejects.toMatchObject({ code: 'UNREACHABLE' });
    for (const it of [refused, away]) expect(it.members()).toEqual({ b3: ['asha'], b4: [] });
  });

  test('not into an archived or a full batch, and not if another manager was first', async () => {
    const it = api({
      b3: ['asha'],
      b4: [],
      b5: Array.from({ length: LIMITS.batchMembers }, (_, n) => `t${n}`),
      b6: [],
    });
    it.batch('b4').status = 'archived';
    await expect(move('asha', FROM_3_TO_4, it.calls)).rejects.toMatchObject({ why: 'archived' });
    await expect(move('asha', { from: 'b3', to: 'b5' }, it.calls)).rejects.toMatchObject({ why: 'full' });
    await expect(move('asha', { from: 'b6', to: 'b5' }, it.calls)).rejects.toMatchObject({ why: 'gone' });
    expect(it.did).toEqual([]);
    // The other one did just the same.
    expect(await move('asha', { from: 'b6', to: 'b3' }, it.calls)).toBe('moved');
  });

  test('an old batch that was archived in between keeps its list', async () => {
    const it = api({ b3: ['asha'], b4: [] });
    it.batch('b3').status = 'archived';
    expect(await move('asha', FROM_3_TO_4, it.calls)).toBe('moved');
    expect(it.members()).toEqual({ b3: ['asha'], b4: ['asha'] });
  });
});

describe('who can be moved', () => {
  const batch = (id: string, trainers: string[] = []) =>
    ({ id, name: id, trainers: trainers.map((one) => ({ id: one, name: one })) }) as unknown as Batch;
  const person = (roles: string[], batches: string[]) =>
    ({ id: 'asha', roles, batches: batches.map((id) => ({ id, name: id })) }) as unknown as Person;

  test('trainees, and only if there is another batch', () => {
    const two = [batch('b3'), batch('b4')];
    expect(canMove(person(['trainee'], ['b3']), two)).toBe(true);
    expect(canMove(person(['trainee'], ['b3']), [batch('b3')])).toBe(false);
    expect(canMove(person(['trainee'], []), [batch('b3')])).toBe(true);
    expect(canMove(person(['trainee'], []), [])).toBe(false);
    // In both after a move that stopped halfway: they can still leave one.
    expect(canMove(person(['trainee'], ['b3', 'b4']), two)).toBe(true);
    expect(canMove(person(['trainer'], ['b3']), two)).toBe(false);
  });

  test('never into, or out of, a batch that they train themselves', () => {
    const known = [batch('b3'), batch('b4', ['asha'])];
    const both = person(['trainee', 'trainer'], ['b3', 'b4']);
    expect(placesOf(both, known).learnsIn.map(({ id }) => id)).toEqual(['b3']);
    expect(canMove(both, known)).toBe(false);
    expect(canMove(both, [...known, batch('b5')])).toBe(true);
  });
});
