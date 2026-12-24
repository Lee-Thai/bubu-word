import StarterKit from "@tiptap/starter-kit";
import { FocusOnClick } from "./focusOnClick";
import { JoinedBorders } from "./borders";
import { FormatPainter } from "./formatPainter";
import { PageBreak } from "./inserts";
import { Link } from "./link";
import { Lists } from "./lists";
import { MarkerKeys } from "./markerKeys";
import { OpaqueBlock, OpaqueInline } from "./opaque";
import { PagedDocument, PageField } from "./page";
import { DocParagraph } from "./paragraph";
import { ParagraphMark } from "./paragraphMark";
import { Floats } from "../floats/extension";
import { ImageNode } from "../images/node";
import { DrawingNode } from "../shapes/node";
import { tableExtensions } from "../tables";
import { Tabs } from "../tabs/extension";
import { PageBreaks } from "../pages/plugin";
import { Toc } from "../toc/node";
import { RegionKeys } from "./region";
import { DocUnderline, RunStyle } from "./runStyle";
import { Sections } from "./sections";
import { SharedSpacing } from "./spacing";

/** Schema and behavior of the document editor. Only what .docx can store is enabled. */
export const documentExtensions = [
  StarterKit.configure({
    blockquote: false,
    bulletList: false,
    code: false,
    codeBlock: false,
    document: false,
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
  MarkerKeys,
  PagedDocument,
  PageField,
  DocParagraph,
  DocUnderline,
  RunStyle,
  Link,
  PageBreak,
  Sections,
  JoinedBorders,
  SharedSpacing,
  Tabs,
  FormatPainter,
  ParagraphMark,
  Lists,
  ...tableExtensions,
  ImageNode,
  Floats,
  Toc,
  PageBreaks,
  OpaqueBlock,
  OpaqueInline,
  DrawingNode,
];

/** The same for a header or footer. Raw XML can only be pasted where it was copied. */
export const regionExtensions = (scope: string) => [
  ...documentExtensions.map((extension) =>
    extension === OpaqueBlock || extension === OpaqueInline || extension === DrawingNode
      ? extension.configure({ scope })
      : extension,
  ),
  RegionKeys,
];
