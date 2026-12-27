import { useCallback, useEffect, useState } from 'react';
import { askedFor, withoutLink, type Asked } from './address';

/** What the address asks for, also if a link is put into an open page, and how to say that it has been dealt with. */
export function useAsked(): [asked: Asked | null, done: () => void] {
  const [asked, setAsked] = useState(() => askedFor(window.location.hash));
  useEffect(() => {
    const paste = () => setAsked(askedFor(window.location.hash));
    window.addEventListener('hashchange', paste);
    return () => window.removeEventListener('hashchange', paste);
  }, []);
  const done = useCallback(() => {
    setAsked(null);
    withoutLink();
  }, []);
  return [asked, done];
}
