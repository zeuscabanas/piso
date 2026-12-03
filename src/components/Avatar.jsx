// Círculo con la inicial y un color fijo por persona.
export const COLORS = ['#e0a83a', '#5fb49c', '#e07a5f', '#7b9fe0', '#c58bd6', '#9bc25b', '#e58fb0', '#6cc5d9'];

export function Avatar({ member, size = 28, you }) {
  if (!member) return null;
  if (member.avatar) {
    return (
      <img
        className="avatar"
        src={member.avatar}
        alt={you ? `${member.name} (tú)` : member.name}
        title={member.name}
        width={size}
        height={size}
        style={{ width: size, height: size, boxShadow: `0 0 0 2px ${member.color ?? COLORS[0]}` }}
      />
    );
  }
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.46, background: member.color ?? COLORS[0] }}
      title={member.name}
      aria-label={you ? `${member.name} (tú)` : member.name}
    >
      {member.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function AvatarStack({ ids, byId, size = 22 }) {
  return (
    <span className="avatar-stack">
      {ids.map((id) => (
        <Avatar key={id} member={byId[id]} size={size} />
      ))}
    </span>
  );
}
