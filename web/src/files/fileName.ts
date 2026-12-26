/** A name as every system takes it for a file, without an ending. */
export const fileName = (wanted: string) =>
  wanted
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')
    .slice(0, 80) || 'rack';
