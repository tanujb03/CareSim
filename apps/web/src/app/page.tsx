import { redirect } from 'next/navigation';

/** S3-11 builds the landing page. Until then the way in is the door, or the visits of someone who is signed in. */
export default function Page() {
  redirect('/visits');
}
