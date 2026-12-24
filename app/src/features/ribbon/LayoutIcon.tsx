const PAPER = "M4.5 1.5h9v15h-9z";

const SHAPES = {
  margins: `${PAPER}M7 1.5v15M11.5 1.5v15M4.5 4h9M4.5 14h9`,
  portrait: PAPER,
  landscape: "M1.5 4.5h15v9h-15z",
  paper: "M4.5 1.5h6l3 3v12h-9zM10.5 1.5v3h3",
  header: `${PAPER}M6.5 4h5M6.5 5.5h5`,
  footer: `${PAPER}M6.5 12.5h5M6.5 14h5`,
  number: `${PAPER}M7.5 7h4M7.5 10.5h4M8.8 5.5l-.6 6.5M10.8 5.5l-.6 6.5`,
  section: "M4.5 1.5v4h9v-4M2.5 9h2M6.5 9h2M10.5 9h2M14.5 9h1M4.5 16.5v-4h9v4",
  toc: "M2.5 4.5h8M13 4.5h2.5M4.5 9h6M13 9h2.5M4.5 13.5h6M13 13.5h2.5",
  close: "M4.5 4.5l9 9M13.5 4.5l-9 9",
};

export function LayoutIcon({ shape }: { shape: keyof typeof SHAPES }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden>
      <path d={SHAPES[shape]} />
    </svg>
  );
}
