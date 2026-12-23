// pnpm eval <job>. The jobs arrive with the AI work; until then this says so instead of pretending.
const job = process.argv[2];
console.error(job ? `There is no AI test called "${job}" yet.` : 'Name a job: pnpm eval <job>. There are none yet.');
process.exit(1);
