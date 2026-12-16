export function StudentAvatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
  // Для одного імені колір завжди однаковий
  let hash = 0;
  for (const letter of name) {
    hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  }
  return (
    <span aria-hidden="true" className="student-avatar" data-tone={hash % 6}>
      {initials}
    </span>
  );
}
