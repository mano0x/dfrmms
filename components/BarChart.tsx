import { barWidths, type ChartRow } from "@/lib/statistics";

/**
 * A graph of bars, drawn by the page itself (FR-STA-08): no library and no
 * canvas, black on grey like the rest of the system.
 *
 * Every bar has its name and its number as text above it, so the drawing
 * adds nothing that a screen reader needs and is hidden from one. The
 * length of a bar is an attribute of the drawing, not an inline style, so
 * a stricter content security policy would not stop it.
 */
export function BarChart({ id, title, rows, empty }: { id: string; title: string; rows: readonly ChartRow[]; empty: string }) {
  const widths = barWidths(rows.map((row) => row.value));
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h3 id={id} className="text-sm font-semibold text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((row, index) => (
            <li key={`${index}-${row.label}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words text-ink-2">{row.label}</span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">{row.value}</span>
              </div>
              <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="mt-1 block h-2.5 w-full" aria-hidden="true" focusable="false">
                <rect x="0" y="0" width="100" height="4" className="fill-line" />
                <rect x="0" y="0" width={widths[index]} height="4" className="fill-ink" />
              </svg>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
