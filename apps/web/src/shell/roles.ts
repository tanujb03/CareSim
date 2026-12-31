import type { Me } from '@caresim/contracts';
import { READY_LANGUAGES } from '@caresim/lang';

/** Trainees have the phone's frame. Whoever also has another role in this centre works, and has the laptop's. */
export const isTrainee = ({ active }: Me): boolean => active?.roles.every((role) => role === 'trainee') ?? false;

export const isManager = ({ active }: Me): boolean => active?.roles.includes('manager') ?? false;
export const isReviewer = ({ active }: Me): boolean => active?.roles.includes('reviewer') ?? false;
export const isTrainer = ({ active }: Me): boolean => active?.roles.includes('trainer') ?? false;

/** The first page of each person. Trainers get theirs with their own chapter. */
export const homeOf = (me: Me): '/visits' | '/centre/people' | '/reviews' | '/me' => {
  if (isTrainee(me)) return '/visits';
  if (isManager(me)) return '/centre/people';
  return me.active?.roles.every((role) => role === 'reviewer') ? '/reviews' : '/me';
};

/** Where somebody begins who has just activated. Trainees are asked for a language only when there is one to choose. */
export const firstOf = (me: Me): '/welcome' | '/welcome/privacy' | ReturnType<typeof homeOf> => {
  if (!isTrainee(me)) return homeOf(me);
  return READY_LANGUAGES.length > 1 ? '/welcome' : '/welcome/privacy';
};
