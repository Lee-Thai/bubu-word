type Lines = "all" | "outer" | "inner" | "none";

/** A small table showing which of its borders are drawn. */
export function TableIcon({ lines }: { lines: Lines }) {
  const outer = lines === "all" || lines === "outer";
  const inner = lines === "all" || lines === "inner";
  const dash = (on: boolean) => (on ? undefined : "1 2");
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden>
      <rect x="1.5" y="1.5" width="15" height="15" strokeDasharray={dash(outer)} />
      <path d="M9 2v14M2 9h14" strokeDasharray={dash(inner)} />
    </svg>
  );
}
