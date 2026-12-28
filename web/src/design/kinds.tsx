import { Icon } from './icons';
import type { Kind } from './kindDrawings';

export function KindIcon({ kind, size }: { kind: Kind; size?: number }) {
  return <Icon name={kind} size={size} kind={kind} />;
}
