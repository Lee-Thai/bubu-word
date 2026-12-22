import { create } from "zustand";
import { errorMessage } from "../i18n/errorMessage";

interface ErrorDialogState {
  error: { title: string; message: string } | null;
}

export const useErrorDialog = create<ErrorDialogState>(() => ({ error: null }));

export const showMessage = (title: string, message: string) =>
  useErrorDialog.setState({ error: { title, message } });

/** Shows a failed command to the user. */
export const showError = (title: string, error: unknown) =>
  showMessage(title, errorMessage(error));
