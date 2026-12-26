import { counted } from '../../model/counted';

/** Cables of the desk that a newer rack leaves without their jack, named before it is taken. */
export function LostCables({ names }: { names: readonly string[] }) {
  if (!names.length) return null;
  return (
    <p className="planning-warning">
      <span>
        {counted(names.length, 'cable')} of the desk {names.length === 1 ? 'loses its' : 'lose their'} jack and{' '}
        {names.length === 1 ? 'hangs' : 'hang'} loose: {names.join('; ')}
      </span>
    </p>
  );
}
