import StarterKit from "@tiptap/starter-kit";
import { FocusOnClick } from "./focusOnClick";
import { JoinedBorders } from "./borders";
import { PageBreak } from "./inserts";
import { Link } from "./link";
import { Lists } from "./lists";
import { OpaqueBlock, OpaqueInline } from "./opaque";
import { DocParagraph } from "./paragraph";
import { ParagraphMark } from "./paragraphMark";
import { ImageNode } from "../images/node";
import { tableExtensions } from "../tables";
import { DocUnderline, RunStyle } from "./runStyle";
import { SharedSpacing } from "./spacing";

/** Schema and behavior of the document editor. Only what .docx can store is enabled. */
export const documentExtensions = [
  StarterKit.configure({
    blockquote: false,
    bulletList: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    link: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    paragraph: false,
    trailingNode: false,
    underline: false,
  }),
  FocusOnClick,
  DocParagraph,
  DocUnderline,
  RunStyle,
  Link,
  PageBreak,
  JoinedBorders,
  SharedSpacing,
  ParagraphMark,
  Lists,
  ...tableExtensions,
  ImageNode,
  OpaqueBlock,
  OpaqueInline,
];
