import { cookies } from 'next/headers';
import { Known } from '../landing/known.tsx';
import { Landing } from '../landing/landing.tsx';

/** The API's cookie. Only whether there is one is looked at here: whose it is, only the API can say. */
const SESSION = 'cs_session';

/** The landing page, for everybody whom nobody knows. Whoever is signed in goes on to their own first page. */
export default async function Page() {
  const mayBeSomebody = (await cookies()).has(SESSION);
  return mayBeSomebody ? <Known /> : <Landing />;
}
