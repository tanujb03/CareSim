import type { Me } from '@caresim/contracts';

/** Trainees have the phone's frame. Whoever also has another role in this centre works, and has the laptop's. */
export const isTrainee = ({ active }: Me): boolean => active?.roles.every((role) => role === 'trainee') ?? false;

/** The first page of each person. Staff get theirs with their own chapters. */
export const homeOf = (me: Me): '/visits' | '/me' => (isTrainee(me) ? '/visits' : '/me');
