import { Sheet } from '../design';

declare const __APP_VERSION__: string, __APP_COMMIT__: string;

const REPOSITORY = 'https://github.com/devboy/stellwerk';
const SOURCE = __APP_COMMIT__ ? `${REPOSITORY}/tree/${__APP_COMMIT__}` : REPOSITORY;

const Outside = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** What this is, and where its source and the licences are. */
export function AboutSheet({ onClose }: { onClose(): void }) {
  return (
    <Sheet
      title="Stellwerk"
      detail={`Version ${__APP_VERSION__}${__APP_COMMIT__ && ` · ${__APP_COMMIT__}`}`}
      onClose={onClose}
    >
      <div className="about-sheet">
        <p>Plan and patch a eurorack case in 2D and 3D.</p>
        <p>
          <Outside href={SOURCE}>Source code</Outside> ·{' '}
          <Outside href={`${import.meta.env.BASE_URL}licences.txt`}>Licences</Outside>
        </p>
        <p className="k-small">
          Product and company names belong to their owners. No maker endorses Stellwerk.{' '}
          <Outside href={`${REPOSITORY}/issues/new?template=maker.yml`}>For makers</Outside>
        </p>
      </div>
    </Sheet>
  );
}
