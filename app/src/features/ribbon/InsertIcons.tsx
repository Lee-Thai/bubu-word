const SHAPES = {
  link: "M7.5 10.5l3-3M8 5.5l1.5-1.5a3.2 3.2 0 0 1 4.5 4.5L12.5 10M10 12.5L8.5 14A3.2 3.2 0 0 1 4 9.5L5.5 8",
  symbol: "M2.5 14.5h4v-1.5A5.5 5.5 0 1 1 11.5 13v1.5h4",
  pageBreak: "M4.5 6.5v-4h9v4M4.5 11.5v4h9v-4M1.5 9h2M6 9h2M10.5 9h2M15 9h1.5",
  line: "M1.5 9h15M4.5 4.5h9M4.5 13.5h9",
};

export function InsertIcon({ shape }: { shape: keyof typeof SHAPES }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden>
      <path d={SHAPES[shape]} />
    </svg>
  );
}
