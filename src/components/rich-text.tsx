/**
 * Question text with optional data tables. Lines written as a pipe table
 * ("| Year | Price |", "| --- | --- |", "| 2023 | 4.10 |") are shown as a real
 * table; everything else keeps its line breaks. Server- and client-safe.
 */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const blocks: ({ kind: "text"; lines: string[] } | { kind: "table"; rows: string[][] })[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const isRow = /^\s*\|.*\|\s*$/.test(line);
    const last = blocks.at(-1);
    if (isRow) {
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // the --- divider
      if (last?.kind === "table") last.rows.push(cells);
      else blocks.push({ kind: "table", rows: [cells] });
    } else if (last?.kind === "text") last.lines.push(line);
    else blocks.push({ kind: "text", lines: [line] });
  }
  return (
    <div className={`space-y-2 ${className}`}>
      {blocks.map((b, i) =>
        b.kind === "text" ? (
          b.lines.join("\n").trim() && (
            <p key={i} className="whitespace-pre-wrap">
              {b.lines.join("\n").trim()}
            </p>
          )
        ) : (
          <div key={i} className="overflow-x-auto">
            <table className="min-w-full border-collapse text-sm">
              <thead>
                <tr>
                  {b.rows[0].map((c, j) => (
                    <th key={j} className="border border-line bg-line/30 px-3 py-1.5 text-left font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.slice(1).map((r, k) => (
                  <tr key={k}>
                    {r.map((c, j) => (
                      <td key={j} className="border border-line px-3 py-1.5 tabular-nums">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
    </div>
  );
}

/** A table as pipe-table text, the form saved in a question's prompt. */
export function tableText(table: { columns: string[]; rows: string[][] } | null | undefined) {
  if (!table || !table.columns.length) return "";
  const row = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, "/")).join(" | ")} |`;
  return [row(table.columns), row(table.columns.map(() => "---")), ...table.rows.map(row)].join("\n");
}

/**
 * A question's heading: its number, its text (with any data table) and marks. A part of a written
 * test is saved with its own label on the first line ("1(a)"), which replaces the plain number.
 */
export function QuestionHead({ n, prompt, marks, className = "" }: { n: number; prompt: string; marks?: number; className?: string }) {
  const m = /^(\d+(?:\([a-z]{1,3}\))?)\n/.exec(prompt);
  const label = m ? (m[1].includes("(") ? m[1] : `${m[1]}.`) : `${n}.`;
  const body = m ? prompt.slice(m[0].length) : prompt;
  return (
    <div className={`flex gap-2 text-sm ${className}`}>
      <span className="shrink-0 font-semibold tabular-nums">{label}</span>
      <div className="min-w-0 flex-1">
        <RichText text={body} className="font-medium" />
        {marks !== undefined && (
          <span className="mt-1 block text-xs text-muted">
            [{marks} mark{marks === 1 ? "" : "s"}]
          </span>
        )}
      </div>
    </div>
  );
}

/** Reads pipe-table text back into columns and rows (null when there's no table). */
export function parseTableText(text: string): { columns: string[]; rows: string[][] } | null {
  const rows = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^\|.*\|$/.test(l))
    .map((l) => l.slice(1, -1).split("|").map((c) => c.trim()))
    .filter((cells) => !cells.every((c) => /^:?-{2,}:?$/.test(c)));
  if (!rows.length) return null;
  const [columns, ...body] = rows;
  return { columns, rows: body.map((r) => columns.map((_, i) => r[i] ?? "")) };
}
