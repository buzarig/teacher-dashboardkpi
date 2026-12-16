export function StudentAvatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  const hash = Array.from(name).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
  return (
    <span aria-hidden="true" className="student-avatar" data-tone={hash % 6}>
      {initials}
    </span>
  );
}
