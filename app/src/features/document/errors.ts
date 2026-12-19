import { vi } from "../../shared/i18n/vi";
import { useDocumentStore } from "./documentStore";

/** Shows a failed command to the user. Commands reject with `{ code, detail }`. */
export function showError(title: string, error: unknown) {
  const code = (error as { code?: string } | null)?.code ?? "";
  const messages: Record<string, string> = vi.errors;
  useDocumentStore.setState({
    error: { title, message: messages[code] ?? vi.errors.unknown },
  });
}
