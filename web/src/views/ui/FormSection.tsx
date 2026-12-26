import { useId, type ReactNode } from 'react';
import './ui.css';

/** One matter of a long form: what it is about at the side, its fields beside that. */
export function FormSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const name = useId();
  return (
    <section className="form-section" aria-labelledby={name}>
      <header>
        <h3 id={name} className="k-heading">
          {title}
        </h3>
        {hint && <p className="k-small">{hint}</p>}
      </header>
      <div className="form-section__content">{children}</div>
    </section>
  );
}
