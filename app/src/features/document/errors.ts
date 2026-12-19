import { errorMessage } from "../../shared/i18n/errorMessage";
import { useDocumentStore } from "./documentStore";

/** Shows a failed command to the user. */
export function showError(title: string, error: unknown) {
  useDocumentStore.setState({ error: { title, message: errorMessage(error) } });
}
