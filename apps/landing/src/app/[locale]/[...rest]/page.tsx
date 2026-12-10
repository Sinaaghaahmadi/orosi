import { notFound } from 'next/navigation';

/** Any unknown address lands on the styled not-found page. */
export default function CatchAll() {
  notFound();
}
