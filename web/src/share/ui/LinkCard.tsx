type Props = {
  picture: string | null;
  /** False while a newer picture is being taken. */ fresh: boolean;
  title: string;
  text: string;
  address: string | null;
};

/** A link as messengers and networks show it: picture, title, a line of text, and the site. */
export function LinkCard({ picture, fresh, title, text, address }: Props) {
  return (
    <figure className="link-card" aria-label="How the link will look">
      <div className="link-card__picture" data-fresh={fresh || undefined}>
        {picture && <img src={picture} alt="" decoding="sync" />}
        {!fresh && <p role="status">Taking the picture</p>}
      </div>
      <figcaption>
        <small>{address ? new URL(address).hostname.replace(/^www\./, '') : 'your address'}</small>
        <strong>{title || 'Title'}</strong>
        <span>{text}</span>
      </figcaption>
    </figure>
  );
}
