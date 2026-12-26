import { useEffect, useState } from 'react';
import type { Source } from '../generated/contracts';

const NO_SOURCE: Source = { url: '', label: '' };
const sha256 = async (file: File) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');

/** The file that was picked and not yet taken over, with its address for showing it, its fingerprint and its source. */
export function usePendingPicture() {
  const [file, setFile] = useState<File | null>(null);
  const [hash, setHash] = useState('');
  const [url, setURL] = useState('');
  const [applied, setApplied] = useState(false);
  const [source, setSource] = useState<Source>(NO_SOURCE);
  const [reusesSource, setReusesSource] = useState(false);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    if (!file) {
      setHash('');
      return;
    }
    let active = true;
    void sha256(file)
      .then(next => {
        if (active) setHash(next);
      })
      .catch(() => {
        if (active) setHash('');
      });
    return () => {
      active = false;
    };
  }, [file]);
  const forgetSource = () => {
    setApplied(false);
    setSource(NO_SOURCE);
    setReusesSource(false);
  };
  return {
    file,
    sha256: hash,
    url,
    applied,
    source,
    reusesSource,
    setReusesSource,
    pick(next: File) {
      setFile(next);
      setHash('');
      forgetSource();
      setURL(URL.createObjectURL(next));
    },
    markApplied() {
      setApplied(true);
    },
    typeSource(next: Source) {
      setSource(next);
      setReusesSource(false);
    },
    drop() {
      setFile(null);
      setURL('');
      forgetSource();
    },
  };
}
export type PendingPicture = ReturnType<typeof usePendingPicture>;
