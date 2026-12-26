import { useLayoutEffect, useState, type SyntheticEvent } from 'react';
import { useAskingAgain } from '../views/useAskingAgain';
import { photoPending } from './photosReady';

type Props = {
  href: string;
  width: number;
  height: number;
  opacity: number;
  clipPath: string;
  transform?: string;
  onLoad(): void;
};

/** A panel photograph that fades in when it arrives, and stays up while a sharper or smaller version of it loads. */
export function PanelPhoto({ href, width, height, opacity, clipPath, transform, onLoad }: Props) {
  const [shown, setShown] = useState<{ href: string; attempt: number; first: boolean } | null>(null);
  const again = useAskingAgain();
  // Nobody waits for one that did not come at once; it is asked for again meanwhile.
  const [failed, setFailed] = useState(false),
    waiting = shown === null && !failed;
  useLayoutEffect(() => (waiting ? photoPending() : undefined), [waiting]);
  /** It is only shown once it can be painted at once. */
  const arrive = async ({ currentTarget }: SyntheticEvent<SVGImageElement>) => {
    // Chrome and Safari have this for SVG images too; the types only know it for HTML.
    await (currentTarget as SVGImageElement & { decode?(): Promise<void> }).decode?.().catch(() => undefined);
    setShown(now => ({ href, attempt: again.attempt, first: now === null }));
    onLoad();
  };
  const versions = shown && shown.href !== href ? [shown.href, href] : [href];
  return (
    <>
      {versions.map(version => {
        const visible = version === shown?.href;
        return (
          <image
            key={`${version}#${version === shown?.href ? shown.attempt : again.attempt}`}
            href={version}
            x="0"
            y="0"
            width={width}
            height={height}
            preserveAspectRatio="xMidYMid meet"
            pointerEvents="none"
            opacity={opacity}
            clipPath={clipPath}
            transform={transform}
            className={visible && shown?.first ? 'rack2d-photo-arriving' : undefined}
            visibility={visible ? undefined : 'hidden'}
            onLoad={event => {
              if (version === href && !visible) void arrive(event);
            }}
            onError={() => {
              if (version !== href) return;
              setFailed(true);
              again.failed();
            }}
          />
        );
      })}
    </>
  );
}
