import { loadMessages } from '@caresim/lang';
import { connection } from 'next/server';
import { createTranslator } from 'use-intl/core';
import { apiIsAnswering } from '../health.ts';

// A placeholder that shows the three parts are connected. S1-09 replaces it.
export default async function Page() {
  await connection();
  const answering = await apiIsAnswering(process.env.API_ORIGIN ?? 'http://localhost:4000');
  const t = createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace: 'status' });
  return <main>{t(answering ? 'answering' : 'notAnswering')}</main>;
}
