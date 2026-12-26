import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

/** Text in a field that saves itself when it is left, also when the field itself goes away. A failed save keeps what was typed. */
export function useSavedText(
  saved: string,
  save: (text: string) => Promise<boolean>,
  { required = false }: { required?: boolean } = {},
) {
  const [draft, setDraft] = useState<string | null>(null),
    latest = useRef({ draft, saved, save });
  latest.current = { draft, saved, save };
  const finish = () => {
    const { draft: text, saved: before, save: store } = latest.current,
      next = text?.trim();
    if (next === undefined || next === before || (required && !next)) {
      setDraft(null);
      return;
    }
    void store(next).then(done => {
      if (done) setDraft(now => (now === text ? null : now));
    });
  };
  const leave = useRef(finish);
  leave.current = finish;
  useEffect(() => () => leave.current(), []);
  return {
    value: draft ?? saved,
    onChange: setDraft,
    onBlur: finish,
    onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape') {
        latest.current.draft = null;
        setDraft(null);
      } else if (
        event.key !== 'Enter' ||
        (event.currentTarget instanceof HTMLTextAreaElement && !event.metaKey && !event.ctrlKey)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.blur();
    },
  };
}
