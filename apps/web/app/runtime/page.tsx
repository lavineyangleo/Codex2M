import { redirect } from 'next/navigation';

export default function LegacyRuntimeLink() {
  redirect('/sessions');
}
