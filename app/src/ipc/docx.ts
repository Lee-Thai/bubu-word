import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { DocxDocument } from "./types";

/** Lets the user pick a .docx file, then reads it in Rust. Returns null if cancelled. */
export async function pickAndReadDocx(): Promise<DocxDocument | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Word", extensions: ["docx"] }],
  });
  if (typeof path !== "string") return null;
  return invoke<DocxDocument>("read_docx", { path });
}
