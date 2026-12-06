import { Fragment } from "react";

/**
 * Renders copy written with *x* accent markers: the marked letters use the
 * serif italic accent font (the organimo-style "Learn *s*marter"). Screen
 * readers and search engines get the plain words: the accent is just a span
 * inside the word, so "smarter" stays one word. Words with an accent are kept
 * on one line (the accent's inline box would otherwise allow a break inside it).
 */
export function Accent({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\s+)/).map((word, w) => {
        if (!word.includes("*")) return <Fragment key={w}>{word}</Fragment>;
        const parts = word.split(/(\*[^*]+\*)/g);
        return (
          <span key={w} className="whitespace-nowrap">
            {parts.map((part, i) =>
              part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
                <span key={i} className="accent-letter">
                  {part.slice(1, -1)}
                </span>
              ) : (
                <Fragment key={i}>{part}</Fragment>
              ),
            )}
          </span>
        );
      })}
    </>
  );
}

/** Plain text without the *markers*, for metadata and labels. */
export const plain = (text: string) => text.replace(/\*([^*]+)\*/g, "$1");
