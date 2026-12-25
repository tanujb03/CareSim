// pnpm operator: for whoever runs the platform, on their own computer. It asks for everything, also for the address of
// the database, so that nothing secret stands in a file or in the history of the terminal. Never a route.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { isEasyPin } from '@caresim/contracts';
import { MongoClient, MongoServerSelectionError } from 'mongodb';
import { demoLogins, KNOWN_HERE } from './data/demo.ts';
import { isOnThisComputer } from './local.ts';
import { guessable } from './modules/identity/guessable.ts';
import { createRecovery, type Known, NotDone, type OneTime } from './modules/identity/recovery.ts';

const LOCAL = { database: 'mongodb://localhost:27027/?replicaSet=rs0', web: 'http://localhost:3200' };

let hidden = false;
const screen = new Writable({
  write(text, _, done) {
    if (!hidden) process.stdout.write(text);
    done();
  },
});
// Without a history, or the Up key would show the address at the next question.
const lines = createInterface({
  ...{ input: process.stdin, output: screen, terminal: process.stdin.isTTY === true, historySize: 0 },
});
const typed = lines[Symbol.asyncIterator]();

async function ask(question: string, { secret = false } = {}): Promise<string> {
  process.stdout.write(question);
  hidden = secret;
  const { value, done } = await typed.next();
  hidden = false;
  if (secret || process.stdin.isTTY !== true) process.stdout.write('\n');
  if (done) throw new NotDone('Nothing more was typed.');
  return value.trim();
}
async function mustAgree(question: string): Promise<void> {
  if ((await ask(`${question} Type "yes": `)) !== 'yes') throw new NotDone('You did not type "yes".');
}

const about = ({ login, name, operator, centres }: Known) =>
  `${login} is ${name}${operator ? ', the operator of the platform' : ''}. ${
    centres.length === 0 ? 'They work in no centre.' : `They work in ${centres.join(' and ')}.`
  }`;

function show({ login, code, until }: OneTime, web: string): void {
  const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  console.log(`
Done. This is shown once, and works once, until ${day.format(until)}, India time.

  Page   ${web}/activate
  Email  ${login}
  Code   ${code.slice(0, 3)} ${code.slice(3)}

Whoever has it can choose the password of this login. Give it only to them, and not in a public place.`);
}

let address = '';
let client: MongoClient | undefined;
try {
  address =
    (await ask('Address of the database, not shown while you type. Enter for the one of "pnpm dev": ', {
      secret: true,
    })) || LOCAL.database;
  client = new MongoClient(address, { serverSelectionTimeoutMS: 10_000 });
  const db = client.db((await ask('Name of the database. Enter for "caresim": ')) || 'caresim');
  const { hosts = [] } = await db.command({ hello: 1 });
  const local = isOnThisComputer(address, hosts);
  // A wrong name would quietly make a new, empty database.
  if (!(await db.listCollections({ name: 'users' }, { nameOnly: true }).hasNext()))
    throw new NotDone(`"${db.databaseName}" is not a database of CareSim, or its API has never started.`);
  console.log(local ? 'This is the database on this computer.' : 'This is a database elsewhere, perhaps the live one.');

  console.log(`
1  Make the operator of the platform, or give them a new password
2  Somebody forgot their password, and no centre can help: they work in none, in two, or are the only manager of one
3  Somebody else came in with a person's email, because of a wrong invitation
4  Look whether a test account has a password that can be guessed`);
  const what = await ask('Which one? ');

  if (what === '4') {
    console.log('This takes about a minute.');
    const known = Object.values(KNOWN_HERE);
    const { found, checked, closed } = await guessable(db, { logins: demoLogins(), known, isEasyPin });
    console.log(`Checked ${checked} test accounts. ${closed} more are not there, or have no password yet.`);
    if (found.length > 0) {
      console.log(`These can be guessed: ${found.join(', ')}`);
      if (local) console.log('On this computer that is meant to be so.');
      else process.exitCode = 1;
    } else console.log('None can be guessed with the usual tries, the easy PINs or what this repository says.');
  } else if (what === '1' || what === '2' || what === '3') {
    const web = local ? LOCAL.web : await ask('Address of the web app, such as https://caresim.example: ');
    if (!URL.canParse(web) || new URL(web).origin !== web) throw new NotDone('That is not an address without a path.');
    const recovery = createRecovery({ client, db });
    const email = await ask('Their email: ');
    const known = await recovery.look(email);
    if (known) console.log(about(known));
    if (what === '1') {
      const name = known ? '' : await ask('Nobody has this email yet. Name of the new operator: ');
      await mustAgree(known ? 'End their password, and make them the operator?' : 'Make them the operator?');
      show(await recovery.operator(email, name), web);
    } else if (what === '2') {
      if (known?.onlyManager)
        console.log(`They are the only manager of ${known.centres[0]}. Make sure that it is really them.`);
      if (known) await mustAgree('End their password, and sign them out everywhere?');
      show(await recovery.forgotten(email), web);
    } else {
      const name = known ? await ask('Name of the person whose email it really is: ') : '';
      if (known) await mustAgree('Take the email from whoever uses it now, and give it to its owner?');
      show(await recovery.emailTaken(email, name), web);
    }
  } else throw new NotDone('Type 1, 2, 3 or 4.');
} catch (error) {
  const why =
    error instanceof MongoServerSelectionError
      ? 'The database does not answer. Is the address right, and may this computer reach it?'
      : error instanceof Error
        ? error.message
        : 'Something went wrong.';
  // An error of the driver could repeat the address, which holds a password.
  const said = address ? why.replaceAll(address, 'The address') : why;
  console.error(`${error instanceof NotDone ? 'Nothing was changed.' : 'It stopped.'} ${said}`);
  process.exitCode = 1;
} finally {
  lines.close();
  await client?.close();
}
