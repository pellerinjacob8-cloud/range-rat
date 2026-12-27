// The one big button pinned above the bottom menu (Start, Tee off, Done).
// When the menu collapses on scroll, the button slides down and narrows into
// a pill between the two round buttons, so it all reads as one bar
// (`rr-startbar` in styles.css). For a single button only: rows of two or
// more keep their own bar above the menu.
export function StartBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="rr-startbar">
      <div className="rr-startbar-inner">{children}</div>
    </div>
  );
}
