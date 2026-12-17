const glyphs = {
  SquarePen: "M20.5 11.4a8.6 8.6 0 0 1-8.8 8.4 10 10 0 0 1-4-.8L3 20.5l1.3-4.6a8 8 0 0 1-1.6-4.5 8.9 8.9 0 0 1 17.8 0ZM8.5 11.4h6.2m-3.1-3.1v6.2",
  Search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l5.5 5.5M6.5 10A3.5 3.5 0 0 1 10 6.5",
  ProjectsIcon: "M2.5 8V6a2 2 0 0 1 2-2h4l3 3h8a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V8ZM3 10h18",
  Library: "M12 6Q8 3 2 4.5v14Q8 17 12 20q4-3 10-1.5v-14Q16 3 12 6v14",
  Sparkles: "M12 2l4.7 5L12 12 7.3 7ZM3 15.5a4 4 0 1 0 8 0 4 4 0 1 0-8 0ZM17 12l4.5 8h-9Z",
  Settings2: "M9.6 3l.6-1h3.6l.8 2.5L17 6l2.5-.5 1.8 3-1.8 2v3l1.8 2-1.8 3L17 18l-2.4 1.5-.8 2.5h-3.6l-.8-2.5L7 18l-2.5.5-1.8-3 1.8-2v-3l-1.8-2 1.8-3L7 6l2.4-1.5ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z",
};

export function NavGlyph({ name }: { name: keyof typeof glyphs }) {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={glyphs[name]} />
    </svg>
  );
}
