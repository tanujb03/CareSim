// pnpm seed: the demo centre with its people and batches, and a second centre that must stay hidden from it.
// Without settings it uses the database of "pnpm dev", which must be running.
import { MongoClient, MongoServerSelectionError } from 'mongodb';
import { addDemo } from './data/demo.ts';
import { migrate } from './data/migrations.ts';
import { newToken } from './keyed.ts';
import { areOnThisComputer, isOnThisComputer } from './local.ts';
import { hashSecret } from './modules/identity/secrets.ts';

const uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27027/?replicaSet=rs0';
const name = process.env.MONGODB_DB ?? 'caresim';
/** Everybody can read these here, so they are used on this computer only. */
const KNOWN = { pin: '482915', password: 'only-on-this-computer' };

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(name);
  // The address alone could be a tunnel, so the database is asked for its own name too.
  const { hosts = [] } = await db.command({ hello: 1 });
  const local = isOnThisComputer(uri) && areOnThisComputer(hosts);
  const secrets = local ? KNOWN : { pin: newToken(), password: newToken() }; // Elsewhere, nobody ever learns them.
  await migrate(db);
  const added = await addDemo(db, { pin: await hashSecret(secrets.pin), password: await hashSecret(secrets.password) });
  console.log(added === 0 ? 'The demo data is there already. Nothing changed.' : `Added ${added} documents.`);
  if (local)
    console.log(
      `Sign in as sameer@example.org (manager), kavita@example.org (trainer) or neha@example.org (reviewer), password "${KNOWN.password}", or as SHAKTI-0417 (trainee), PIN ${KNOWN.pin}.`,
    );
  else console.log('This database is not on this computer, so nobody can sign in as these people.');
} catch (error) {
  const away = error instanceof MongoServerSelectionError;
  const why = away ? 'The database does not answer. Is "pnpm dev" running?' : String(error);
  console.error(`Not done. ${why}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
