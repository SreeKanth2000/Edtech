/** Each page of this area rises in softly on navigation (see .rise-in in globals.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="rise-in">{children}</div>;
}
