import { invoke } from "@tauri-apps/api/core";

/** Goes online. Resolves to null when this is the latest version. */
export const checkUpdate = () => invoke<{ version: string } | null>("check_update");

/** Installs what `checkUpdate` found. The app restarts, so success never returns. */
export const installUpdate = () => invoke<void>("install_update");
