import type { JSONContent } from "@tiptap/react";
import type { RunProps } from "../../ipc/types";

type Marks = NonNullable<JSONContent["marks"]>;

const TOGGLES = ["bold", "italic", "strike"] as const;

/** Drops unset attributes, which the editor stores as null. */
export function present<T extends object>(attrs: Record<string, unknown> | undefined): T {
  return Object.fromEntries(
    Object.entries(attrs ?? {}).filter(([, v]) => v !== null && v !== undefined),
  ) as T;
}

/** Character formatting of the model as editor marks. */
export function marksFor(props: RunProps): Marks {
  const marks: Marks = [];
  const off = TOGGLES.filter((name) => props[name] === false);
  for (const name of TOGGLES) if (props[name]) marks.push({ type: name });
  if (props.underline) {
    marks.push({ type: "underline", attrs: { style: props.underline } });
  }
  const attrs = {
    font: props.font ?? null,
    fontAsian: props.fontAsian ?? null,
    size: props.size ?? null,
    color: props.color ?? null,
    highlight: props.highlight ?? null,
    shading: props.shading ?? null,
    vertAlign: props.vertAlign ?? null,
    charStyle: props.style ?? null,
    extra: props.extra?.length ? props.extra : null,
    off: off.length ? off : null,
  };
  if (Object.values(attrs).some((v) => v !== null)) {
    // Same order as in the schema, which loading does not sort.
    marks.unshift({ type: "runStyle", attrs });
  }
  return marks;
}

/** Editor marks as character formatting of the model. */
export function runProps(marks: JSONContent["marks"]): RunProps {
  const props: RunProps = {};
  for (const mark of marks ?? []) {
    switch (mark.type) {
      case "bold":
      case "italic":
      case "strike":
        props[mark.type] = true;
        break;
      case "underline":
        props.underline = mark.attrs?.style ?? "single";
        break;
      case "runStyle": {
        const { charStyle, off, ...rest } = present<
          RunProps & { charStyle?: string; off?: ("bold" | "italic" | "strike")[] }
        >(mark.attrs);
        Object.assign(props, rest);
        if (charStyle) props.style = charStyle;
        for (const name of off ?? []) props[name] ??= false;
        break;
      }
    }
  }
  return props;
}
