/** Target chunk length in characters, and how much of the previous chunk each new one repeats. */
export const CHUNK_SIZE = 1200;
export const CHUNK_OVERLAP = 150;

/**
 * Tidies the text of one page: drops characters Postgres can't store (NUL)
 * and other control characters, rejoins words hyphenated across a line
 * break, and collapses runs of spaces and blank lines.
 */
export function cleanPageText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/([a-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Piece = { text: string; newParagraph: boolean };

/** Splits `text` into pieces no longer than `size`: paragraphs, then sentences, then words. */
function pieces(text: string, size: number): Piece[] {
  const out: Piece[] = [];
  for (const para of text.split(/\n{2,}/)) {
    const p = para.trim();
    if (!p) continue;
    let newParagraph = true;
    const push = (t: string) => {
      if (!t) return;
      out.push({ text: t, newParagraph });
      newParagraph = false;
    };
    if (p.length <= size) {
      push(p);
      continue;
    }
    for (const sentence of p.split(/(?<=[.!?])\s+/)) {
      // A very long "sentence" (tables, lists without punctuation): cut at spaces.
      let rest = sentence.trim();
      while (rest.length > size) {
        const cut = rest.lastIndexOf(" ", size);
        const at = cut > size / 2 ? cut : size;
        push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      push(rest);
    }
  }
  return out;
}

/** The last ~`n` characters of `text`, starting at a word boundary ("" if there is none). */
function tail(text: string, n: number): string {
  if (n <= 0) return "";
  if (text.length <= n) return text;
  const start = text.indexOf(" ", text.length - n);
  return start === -1 ? "" : text.slice(start + 1);
}

/**
 * Splits one page's cleaned text into chunks of about `size` characters,
 * each repeating the last ~`overlap` characters of the one before so that a
 * sentence cut at a boundary still appears whole somewhere. Chunks never
 * cross pages, so every chunk has exactly one page number.
 */
export function chunkPage(text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];

  const chunks: string[] = [];
  let current = "";
  for (const { text: piece, newParagraph } of pieces(clean, size)) {
    const sep = newParagraph ? "\n\n" : " ";
    if (current && current.length + sep.length + piece.length > size) {
      chunks.push(current);
      const carry = tail(current, overlap);
      current = carry ? `${carry}${sep}${piece}` : piece;
    } else {
      current = current ? `${current}${sep}${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
