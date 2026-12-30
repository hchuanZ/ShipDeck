import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AUTH_API, type AvatarIdentity } from "./auth-api";

export function UserAvatar({
  user,
  className,
  preview,
}: {
  user: AvatarIdentity;
  className?: string;
  preview?: string;
}) {
  const initials = user.username.slice(0, 2).toUpperCase();
  const saved = user.avatarVersion
    ? `${AUTH_API.avatars}/${user.id}?v=${user.avatarVersion}`
    : undefined;
  const src = preview ?? saved;
  return (
    <Avatar className={className} aria-hidden="true">
      {src && <AvatarImage key={src} src={src} alt="" />}
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}
