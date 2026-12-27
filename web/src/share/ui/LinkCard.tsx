type Props = {
  picture: string | null;
  /** What to say while the picture is not there as asked for now. */ status: string | null;
  title: string;
  text: string;
  address: string | null;
};

/** A link as messengers and networks show it: picture, title, a line of text, and the site. */
export function LinkCard({ picture, status, title, text, address }: Props) {
  return (
    <figure className="link-card" aria-label="How the link will look">
      <div className="link-card__picture" data-fresh={!status || undefined}>
        {picture && <img src={picture} alt="" decoding="sync" />}
        {status && <p role="status">{status}</p>}
      </div>
      <figcaption>
        <small>{address ? new URL(address).hostname.replace(/^www\./, '') : 'your address'}</small>
        <strong>{title || 'Title'}</strong>
        <span>{text}</span>
      </figcaption>
    </figure>
  );
}
