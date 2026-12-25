import type { Me } from '@caresim/contracts';
import { READY_LANGUAGES } from '@caresim/lang';

/** Trainees have the phone's frame. Whoever also has another role in this centre works, and has the laptop's. */
export const isTrainee = ({ active }: Me): boolean => active?.roles.every((role) => role === 'trainee') ?? false;

/** The first page of each person. Staff get theirs with their own chapters. */
export const homeOf = (me: Me): '/visits' | '/me' => (isTrainee(me) ? '/visits' : '/me');

/** Where somebody begins who has just activated. Trainees are asked for a language only when there is one to choose. */
export const firstOf = (me: Me): '/welcome' | '/welcome/privacy' | '/me' => {
  if (!isTrainee(me)) return '/me';
  return READY_LANGUAGES.length > 1 ? '/welcome' : '/welcome/privacy';
};
