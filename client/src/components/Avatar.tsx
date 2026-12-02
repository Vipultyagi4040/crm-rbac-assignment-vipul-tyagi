import { avatarColor, initials } from '../lib/format';

export function Avatar({ name, size = 30 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: avatarColor(name), fontSize: size * 0.4 }}>
      {initials(name)}
    </span>
  );
}
