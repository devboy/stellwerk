/** A link that leads out of the app, in a tab of its own so that the app stays as it is. */
export const Outside = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);
