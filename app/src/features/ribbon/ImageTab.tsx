import type { Editor } from "@tiptap/react";
import type { Align } from "../../ipc/types";
import type { ImageFormat } from "../../shared/document/images";
import { vi } from "../../shared/i18n/vi";
import { ImageSize } from "./ImageSize";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

const ALIGNMENTS: Align[] = ["left", "center", "right"];

interface Props {
  editor: Editor;
  image: ImageFormat;
  align: Align;
}

/** Tools for the selected picture. */
export function ImageTab({ editor, image, align }: Props) {
  const t = vi.image;
  const chain = () => editor.chain().focus();
  return (
    <>
      <RibbonGroup label={t.size}>
        <ImageSize editor={editor} image={image} />
      </RibbonGroup>
      <RibbonGroup label={t.adjust}>
        <RibbonButton
          label={t.crop}
          active={image.cropping}
          onClick={() => chain().toggleImageCrop().run()}
        />
        <RibbonButton label={t.reset} onClick={() => chain().resetImage().run()} />
        {image.cropping && <span className="image-hint">{t.cropHint}</span>}
      </RibbonGroup>
      <RibbonGroup label={t.alignment}>
        {ALIGNMENTS.map((value) => (
          <RibbonButton
            key={value}
            label={vi.ribbon[value]}
            active={align === value}
            onClick={() => chain().setParagraphProps({ align: value }).run()}
          />
        ))}
      </RibbonGroup>
    </>
  );
}
