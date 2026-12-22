import type { Editor } from "@tiptap/react";
import type { Align } from "../../ipc/types";
import type { FloatSide, ImageFormat, Placement } from "../../shared/document/images";
import { vi } from "../../shared/i18n/vi";
import { ImageSize } from "./ImageSize";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

const ALIGNMENTS: FloatSide[] = ["left", "center", "right"];
const PLACEMENTS: Placement[] = ["inline", "front", "behind"];
const HINTS: Partial<Record<Placement, string>> = {
  front: vi.image.frontHint,
  behind: vi.image.behindHint,
};

interface Props {
  editor: Editor;
  image: ImageFormat;
  align: Align;
}

/** Tools for the selected picture. */
export function ImageTab({ editor, image, align }: Props) {
  const t = vi.image;
  // Scrolling would go to the place that a free picture has in the text.
  const chain = () => editor.chain().focus(undefined, { scrollIntoView: false });
  const free = image.placement !== "inline";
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
      <RibbonGroup label={t.placement}>
        <div className="ribbon-column">
          {PLACEMENTS.map((value) => (
            <RibbonButton
              key={value}
              label={t[value]}
              hint={HINTS[value]}
              active={image.placement === value}
              onClick={() => chain().placeImage(value).run()}
            />
          ))}
        </div>
      </RibbonGroup>
      {free && (
        <RibbonGroup label={t.order}>
          <div className="ribbon-column">
            <RibbonButton label={t.toTop} onClick={() => chain().restackImage("top").run()} />
            <RibbonButton label={t.toBottom} onClick={() => chain().restackImage("bottom").run()} />
          </div>
        </RibbonGroup>
      )}
      <RibbonGroup label={t.alignment}>
        {ALIGNMENTS.map((value) => (
          <RibbonButton
            key={value}
            label={vi.ribbon[value]}
            active={(free ? image.align : align) === value}
            onClick={() =>
              free ? chain().alignFloat(value).run() : chain().setParagraphProps({ align: value }).run()
            }
          />
        ))}
      </RibbonGroup>
    </>
  );
}
