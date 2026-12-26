import { IconButton } from '../../design';
import type { MenuSetting } from '../../model/menuSettings';

/** What is noted of a module's menu. It was written elsewhere and can only be removed here. */
export function MenuSettings({
  settings,
  onForget,
}: {
  settings: readonly MenuSetting[];
  onForget(key: string): void;
}) {
  return (
    <ul className="menu-settings" aria-label="In its menu">
      {settings.map(({ key, words }) => (
        <li key={key}>
          <span>In its menu: {words}</span>
          <IconButton icon="close" label={`Forget ${words}`} side="left" onClick={() => onForget(key)} />
        </li>
      ))}
    </ul>
  );
}
