import { Node } from "@tiptap/core";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { imageSize, type Pixels } from "../../../ipc/image";
import {
  cropKey,
  EMU_PER_PX,
  type ImageAttrs,
  imageFormat,
  MAX_IMAGE,
  MIN_IMAGE,
} from "../../../shared/document/images";
import { vi } from "../../../shared/i18n/vi";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { showError } from "../../../shared/state/errorDialog";
import { useUi } from "../../../shared/state/ui";
import { fileDropPlugin } from "./drop";
import { fitted, NO_CROP, type Size, uncropped } from "./geometry";
import { roomAt } from "./insert";
import { loadedImage } from "./media";
import { handlePicturePaste, addPictures, pastePixels, pasteRichHtml } from "./paste";
import { ImageView } from "./view";
import "./images.css";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    images: {
      /** Adds picture files at the cursor and opens the picture tools. Errors are shown to the user. */
      insertImages: (files: Blob[]) => ReturnType;
      /** Adds a picture given as raw pixels. */
      insertPixels: (pixels: Pixels) => ReturnType;
      /** Pastes HTML and adds the pictures in it. */
      pasteHtml: (html: string) => ReturnType;
      setImageSize: (size: Size) => ReturnType;
      /** Back to the natural size, without a crop. */
      resetImage: () => ReturnType;
      toggleImageCrop: () => ReturnType;
    };
  }
}

const selectedImage = (view: EditorView) =>
  imageFormat(view.state) ? (view.state.selection as NodeSelection) : null;

function change(view: EditorView, pos: number, attrs: Partial<ImageAttrs>) {
  const { tr } = view.state;
  tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)!.attrs, ...attrs });
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
}

async function reset(view: EditorView) {
  const selection = selectedImage(view);
  if (!selection) return;
  const { id } = selection.node.attrs;
  try {
    const [width, height] = await imageSize(id);
    const now = selectedImage(view);
    // Another picture may be selected by now.
    if (view.isDestroyed || now?.node.attrs.id !== id) return;
    change(view, now!.from, { ...fitted({ width, height }, roomAt(now!.$from)), crop: null });
  } catch (error) {
    showError(vi.image.resetFailed, error);
  }
}

/** Puts the cursor behind a selected picture or drawing, so typing does not replace it. */
function leaveImage(view: EditorView): boolean {
  const { selection } = view.state;
  if (!(selection instanceof NodeSelection)) return false;
  if (!["image", "drawing"].includes(selection.node.type.name)) return false;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, selection.to)));
  return true;
}

/**
 * WebKit finds nothing to copy in a selected picture and turns the commands off,
 * unless the page says that it handles them.
 */
function allowCopy(view: EditorView, event: Event): boolean {
  if (!selectedImage(view)) return false;
  event.preventDefault();
  return true;
}

const imagePlugin = () =>
  new Plugin<number | null>({
    key: cropKey,
    state: {
      init: () => null,
      apply(tr, value, _, state) {
        const meta = tr.getMeta(cropKey) as number | null | undefined;
        const pos = meta !== undefined ? meta : value === null ? null : tr.mapping.map(value, -1);
        // Cropping ends as soon as something else is selected.
        const { selection } = state;
        return selection instanceof NodeSelection && selection.from === pos ? pos : null;
      },
    },
    props: {
      decorations(state) {
        const pos = cropKey.getState(state);
        if (pos === null || pos === undefined) return null;
        const decoration = Decoration.node(pos, pos + 1, {}, { cropping: true });
        return DecorationSet.create(state.doc, [decoration]);
      },
      handlePaste: handlePicturePaste,
      handleKeyDown(view, event) {
        if (event.isComposing) return false;
        if (imageFormat(view.state)?.cropping && (event.key === "Enter" || event.key === "Escape")) {
          view.dispatch(view.state.tr.setMeta(cropKey, null));
          return true;
        }
        // The new line goes behind the picture.
        if (event.key === "Enter") leaveImage(view);
        return false;
      },
      handleTextInput(view, _from, _to, text) {
        if (!leaveImage(view)) return false;
        view.dispatch(view.state.tr.insertText(text).scrollIntoView());
        return true;
      },
      handleDOMEvents: {
        beforecopy: allowCopy,
        beforecut: allowCopy,
        // Input methods change the page themselves, so the cursor has to be ready.
        compositionstart(view) {
          leaveImage(view);
          return false;
        },
      },
      handleDoubleClickOn(_view, _pos, node) {
        if (node.type.name === "image") useUi.getState().setTab("image");
        return false;
      },
    },
  });

/** A picture in the text, in front of it or behind it. */
export const ImageNode = Node.create({
  name: "image",
  // Before the plugins of tables, which also handle pasting.
  priority: 1200,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    const names = ["id", "width", "height", "crop", "float", "xml"];
    const attribute = (name: string) => ({
      default: null,
      rendered: false,
      // Left alone, the `width` of the HTML element would win, which is in pixels.
      parseHTML: (el: HTMLElement) => JSON.parse(el.dataset.image!)[name],
    });
    return Object.fromEntries(names.map((name) => [name, attribute(name)]));
  },

  // Raw XML and paths are accepted from the clipboard only when they came from this document.
  parseHTML: () => [
    {
      tag: "img[data-image]",
      getAttrs: (el) =>
        el.dataset.token === useDocumentInfo.getState().token ? null : false,
    },
  ],

  /** Only for the clipboard. The page uses `ImageView`. */
  renderHTML({ node }) {
    const attrs = node.attrs as ImageAttrs;
    const whole = uncropped(attrs, attrs.crop ?? NO_CROP);
    return [
      "img",
      {
        src: loadedImage(attrs.id) ?? "",
        width: Math.round(whole.width / EMU_PER_PX),
        height: Math.round(whole.height / EMU_PER_PX),
        "data-image": JSON.stringify(attrs),
        "data-token": useDocumentInfo.getState().token,
      },
    ];
  },

  addNodeView() {
    return ({ node, view, getPos, decorations }) =>
      new ImageView(node, view, getPos as () => number | undefined, decorations);
  },

  addCommands() {
    return {
      insertImages:
        (files) =>
        ({ view, dispatch }) => {
          if (dispatch) {
            void addPictures(view, files, vi.image.insertFailed).then(() => {
              if (!view.isDestroyed && imageFormat(view.state)) useUi.getState().setTab("image");
            });
          }
          return true;
        },
      insertPixels:
        (pixels) =>
        ({ view, dispatch }) => {
          if (dispatch) void pastePixels(view, pixels);
          return true;
        },
      pasteHtml:
        (html) =>
        ({ view, dispatch }) => {
          // After this command, because pasting dispatches changes of its own.
          if (dispatch) queueMicrotask(() => void pasteRichHtml(view, html));
          return true;
        },
      setImageSize:
        ({ width, height }) =>
        ({ tr, state, dispatch }) => {
          if (!imageFormat(state)) return false;
          const { from, node } = state.selection as NodeSelection;
          const side = (n: number) => Math.round(Math.min(MAX_IMAGE, Math.max(MIN_IMAGE, n)));
          if (dispatch) {
            tr.setNodeMarkup(from, undefined, { ...node.attrs, width: side(width), height: side(height) });
            tr.setSelection(NodeSelection.create(tr.doc, from));
          }
          return true;
        },
      resetImage:
        () =>
        ({ view, dispatch }) => {
          if (dispatch) void reset(view);
          return true;
        },
      toggleImageCrop:
        () =>
        ({ tr, state, dispatch }) => {
          const format = imageFormat(state);
          if (!format) return false;
          if (dispatch) tr.setMeta(cropKey, format.cropping ? null : state.selection.from);
          return true;
        },
    };
  },

  addProseMirrorPlugins: () => [imagePlugin(), fileDropPlugin()],
});
