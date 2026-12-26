import developerIcon from '../../../assets/developer.png?no-inline';
import { useLang } from '../i18n';

export function isDeveloper(user?: { username?: string | null; displayName?: string | null } | null): boolean {
  const username = user?.username?.trim().toLowerCase();
  const displayName = user?.displayName?.trim().toLowerCase();
  return username === 'ascend' || displayName === 'ascend';
}

export function DeveloperBadge({ size = 18 }: { size?: number }) {
  const label = useLang() === 'ru' ? 'Разработчик' : 'Developer';
  return (
    <img
      className="dev-badge"
      src={developerIcon}
      width={size}
      height={size}
      alt={label}
      title={label}
      draggable={false}
    />
  );
}
