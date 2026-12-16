import { formatNumber } from '@/lib/format';

/** The formatted value is available immediately to screen readers and without motion. */
export function RollingNumber({ value }: { value: number }) {
  const formatted = formatNumber(value);
  return (
    <span className="number">
      <span className="sr-only">{formatted}</span>
      <span aria-hidden="true" className="digits" key={value}>
        {Array.from(formatted, (char, i) => (
          <span key={i} className="digit">
            <span style={{ animationDelay: `${i * 65}ms` }}>
              {/\d/.test(char) && <><b>{(Number(char) + 8) % 10}</b><b>{(Number(char) + 9) % 10}</b></>}
              <b>{char}</b>
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
