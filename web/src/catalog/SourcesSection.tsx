import type { Source } from '../generated/contracts';
import { sourceURLIsSafe } from '../model/libraryDraft';
import { FormSection } from '../views/ui/FormSection';

/** Where the facts and the picture of a module come from. */
export function SourcesSection({
  sources,
  picture,
}: {
  sources: readonly Source[];
  /** The source of the module's own picture, if it has one. */ picture: Source | undefined;
}) {
  return (
    <FormSection title="Where this comes from">
      {sources.length ? (
        <ul className="catalog-sources">
          {sources.map((source, index) => (
            <li key={`${source.url}:${index}`}>
              <span>
                {source.label}
                {source === picture ? ' (the picture)' : ''}
              </span>
              {sourceURLIsSafe(source.url) ? (
                <>
                  {' '}
                  ·{' '}
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.url}
                  </a>
                </>
              ) : source.url ? (
                <span> · {source.url}</span>
              ) : null}
              {source.license && <span className="k-small"> · Licence: {source.license}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="k-small">Nothing is noted.</p>
      )}
    </FormSection>
  );
}
