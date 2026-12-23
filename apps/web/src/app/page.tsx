import { apiStatusText } from '@caresim/lang';
import { connection } from 'next/server';
import { apiIsAnswering } from '../health.ts';

// A placeholder that shows the three parts are connected. S1-09 replaces it.
export default async function Page() {
  await connection();
  const answering = await apiIsAnswering(process.env.API_ORIGIN ?? 'http://localhost:4000');
  return <main>{apiStatusText(answering)}</main>;
}
