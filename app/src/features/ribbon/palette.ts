/** Text colors offered in the ribbon, as stored in .docx. These are document data. */
export const TEXT_COLORS = [
  "000000 434343 666666 999999 B7B7B7 CCCCCC D9D9D9 EFEFEF F3F3F3 FFFFFF",
  "980000 FF0000 FF9900 FFFF00 00FF00 00FFFF 4A86E8 0000FF 9900FF FF00FF",
  "E6B8AF F4CCCC FCE5CD FFF2CC D9EAD3 D0E0E3 C9DAF8 CFE2F3 D9D2E9 EAD1DC",
  "CC4125 E06666 F6B26B FFD966 93C47D 76A5AF 6D9EEB 6FA8DC 8E7CC3 C27BA0",
  "A61C00 CC0000 E69138 F1C232 6AA84F 45818E 3C78D8 3D85C6 674EA7 A64D79",
  "5B0F00 660000 783F04 7F6000 274E13 0C343D 1C4587 073763 20124D 4C1130",
].flatMap((row) => row.split(" "));

/** All highlights .docx knows, except white. Each has a `--highlight-*` token. */
export const HIGHLIGHTS = [
  "yellow", "green", "cyan", "magenta", "blue",
  "red", "darkBlue", "darkCyan", "darkGreen", "darkMagenta",
  "darkRed", "darkYellow", "darkGray", "lightGray", "black",
] as const;
