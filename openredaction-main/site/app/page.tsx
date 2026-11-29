import { redirect } from 'next/navigation';

/** 첫 화면은 곧바로 작업 화면으로 보낸다. */
export default function RootPage() {
  redirect('/legal-pro');
}
