import { UserRound } from 'lucide-react';
import { getAvatarPublicUrl } from '@/lib/profile';

export function MemberAvatar({
  avatarPath,
  name,
  size = 40,
}: {
  avatarPath?: string | null;
  name?: string | null;
  size?: number;
}) {
  const url = getAvatarPublicUrl(avatarPath);
  const iconSize = Math.max(16, Math.round(size * 0.5));

  return (
    <div
      className="member-avatar-frame"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={name ? `${name} profile picture` : 'Profile picture'}
          width={size}
          height={size}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <UserRound size={iconSize} />
      )}
    </div>
  );
}
