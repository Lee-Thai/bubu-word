import { vi } from "./vi";

/** Text for a failed command. Commands reject with `{ code, detail }`. */
export function errorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  const messages: Record<string, string> = vi.errors;
  return messages[code] ?? vi.errors.unknown;
}
