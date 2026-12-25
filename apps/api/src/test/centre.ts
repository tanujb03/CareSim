import type { CentreRole, Person } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { newId } from '../ids.ts';
import { newPhone, PASSWORD, type Phone, type signInServer } from './people.ts';

type Server = Pick<Awaited<ReturnType<typeof signInServer>>, 'server' | 'person'>;
export type Who = Awaited<ReturnType<Server['person']>>;
type Raw = { _id: string; [field: string]: unknown };
export type Asked = { id: string; name: string; roles: CentreRole[]; email?: string; batchId?: string };
export type Given = { person: Person; code?: string };

export const email = () => `${newId().slice(-12)}@example.org`;
export const result = ({ status, answer }: { status: number; answer?: { code?: string } }) => [status, answer?.code];
export const trainee = (more: Partial<Asked> = {}): Asked => ({
  id: newId(),
  name: 'पूजा नाईक',
  roles: ['trainee'],
  ...more,
});

/** The official course, which every centre shares. */
export const COURSE = newId();

/** What a manager or a trainer does with people, as their page would do it. */
export function centreTools({ db, server, person }: Server & { db: Db }) {
  let visitor = 0;
  /** Each phone has an address of its own, so that one test's wrong tries are not another's. */
  const newVisitor = () => newPhone(server, { 'x-caresim-visitor': `10.9.${visitor >> 8}.${visitor++ & 255}` });
  const raw = (name: string) => db.collection<Raw>(name);
  const saved = (name: string, _id: string) => raw(name).findOne({ _id });
  const membership = (who: Pick<Who, 'membershipId'>) => saved('memberships', who.membershipId);

  /** Someone of a centre, signed in on a phone. */
  async function staff(roles: CentreRole[], more: { centreId?: string; name?: string } = {}) {
    const who = await person({ login: email(), secret: PASSWORD, roles, ...more });
    const phone = newVisitor();
    await phone.signIn(who.login, PASSWORD);
    return { ...who, phone };
  }
  async function batch(centreId: string, trainers: Who[], trainees: Pick<Who, 'userId'>[] = [], more = {}) {
    const ids = { trainerIds: trainers.map((t) => t.userId), memberIds: trainees.map((t) => t.userId) };
    const course = { code: 'HSS/Q6002', version: '2.0' };
    await raw('frameworks').updateOne({ _id: COURSE }, { $setOnInsert: course }, { upsert: true });
    const doc = {
      _id: newId(),
      centreId,
      name: 'Batch 3',
      frameworkId: COURSE,
      status: 'active',
      rev: 0,
      ...ids,
      ...more,
    };
    await raw('batches').insertOne(doc);
    return doc._id;
  }
  const invite = (phone: Phone, people: Asked[]) => phone.confirmed('people.invite', '', { people });
  const setRoles = (phone: Phone, id: string, roles: CentreRole[], rev = 0) =>
    phone.confirmed('people.setRoles', id, { rev, roles });
  const rename = (phone: Phone, id: string, name: string, rev = 0) =>
    phone.call('PATCH', `/people/${id}`, { rev, name });
  const archive = (phone: Phone, id: string) => phone.confirmed('batches.archive', id);
  const remove = (phone: Phone, id: string, body = {}) => phone.confirmed('people.remove', id, body);
  const reset = (phone: Phone, id: string) => phone.post(`/people/${id}/reset`);
  const page = async (phone: Phone, query = {}): Promise<Person[]> =>
    (await phone.get(`/people?${new URLSearchParams(query)}`)).answer.items;
  /** Invited by a manager, with the code that only the manager saw. */
  async function invitedBy(phone: Phone, asked: Asked) {
    const { status, answer } = await invite(phone, [asked]);
    if (status !== 201) throw new Error(`Not invited: ${status} ${answer.code}`);
    const [{ person: made, code }] = answer.people;
    const login: string = made.login ?? made.email;
    return { membershipId: asked.id, login, code: code as string };
  }

  const does = { invite, rename, setRoles, remove, reset, archive };
  return { newVisitor, raw, saved, membership, staff, batch, ...does, page, invitedBy };
}
