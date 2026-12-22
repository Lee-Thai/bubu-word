//! The drawing markup of a picture.

use bubu_docx_model::{Crop, Float, Image};

use crate::float::{self, frame, frame_mut};
use crate::template::W_NS;
use crate::xml::Element;

const DRAWING_NS: &str = "http://schemas.openxmlformats.org/drawingml/2006";

/// What the editor shows and changes of a picture.
#[derive(Debug, PartialEq)]
pub struct Picture {
    pub relationship: String,
    pub width: u32,
    pub height: u32,
    pub crop: Crop,
    pub float: Option<Float>,
}

impl Picture {
    /// Reads a run with a picture. Turned, mirrored and linked pictures, those with
    /// text around them, charts and shapes give nothing.
    pub fn read(run: &Element) -> Option<Picture> {
        let frame = frame(run)?;
        let float = float::read(frame)?;
        let extent = frame.child("wp:extent")?;
        let pic = frame
            .child("a:graphic")?
            .child("a:graphicData")?
            .child("pic:pic")?;
        let transform = pic.child("pic:spPr").and_then(|p| p.child("a:xfrm"));
        let turned = |name| {
            let value = transform.and_then(|t| t.attr(name));
            !matches!(value, None | Some("0" | "false"))
        };
        if turned("rot") || turned("flipH") || turned("flipV") {
            return None;
        }
        let fill = pic.child("pic:blipFill")?;
        let size = |name| extent.attr(name)?.parse().ok().filter(|n: &u32| *n > 0);
        let rect = fill.child("a:srcRect");
        let side = |name| {
            let value = rect.and_then(|r| r.attr(name));
            value.and_then(|v| v.parse().ok()).unwrap_or(0)
        };
        let crop = Crop {
            left: side("l"),
            top: side("t"),
            right: side("r"),
            bottom: side("b"),
        };
        let visible = |a: i32, b: i32| i64::from(a) + i64::from(b) < 100_000;
        if !visible(crop.left, crop.right) || !visible(crop.top, crop.bottom) {
            return None;
        }
        Some(Picture {
            relationship: fill.child("a:blip")?.attr("r:embed")?.to_string(),
            width: size("cx")?,
            height: size("cy")?,
            crop,
            float,
        })
    }
}

/// Puts the place, size and crop of `image` into the run it was read from.
pub fn update(run: &mut Element, image: &Image) -> Option<()> {
    let set_size = |e: &mut Element| {
        e.set_attr("cx", image.width.to_string());
        e.set_attr("cy", image.height.to_string());
    };
    let frame = frame_mut(run)?;
    if float::read(frame).flatten() != image.float {
        float::place(frame, image.float.as_ref());
    }
    float::drop_relative_size(frame);
    set_size(frame.child_mut("wp:extent")?);
    let pic = frame
        .child_mut("a:graphic")?
        .child_mut("a:graphicData")?
        .child_mut("pic:pic")?;
    let own_size = pic
        .child_mut("pic:spPr")
        .and_then(|p| p.child_mut("a:xfrm"))
        .and_then(|t| t.child_mut("a:ext"));
    if let Some(own_size) = own_size {
        set_size(own_size);
    }
    let fill = pic.child_mut("pic:blipFill")?;
    if fill.child("a:srcRect").is_none() {
        let is_blip =
            |n: &crate::xml::Node| matches!(n, crate::xml::Node::Element(e) if e.name == "a:blip");
        let at = fill.children.iter().position(is_blip)? + 1;
        let rect = Element {
            name: "a:srcRect".into(),
            ..Element::default()
        };
        fill.children.insert(at, crate::xml::Node::Element(rect));
    }
    let rect = fill.child_mut("a:srcRect")?;
    let Crop {
        left,
        top,
        right,
        bottom,
    } = image.crop;
    rect.attrs = [("l", left), ("t", top), ("r", right), ("b", bottom)]
        .into_iter()
        .filter(|(_, v)| *v != 0)
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
    Some(())
}

/// Points to the picture from another part of the package.
pub fn set_relationship(run: &mut Element, id: &str) -> Option<()> {
    frame_mut(run)?
        .child_mut("a:graphic")?
        .child_mut("a:graphicData")?
        .child_mut("pic:pic")?
        .child_mut("pic:blipFill")?
        .child_mut("a:blip")?
        .set_attr("r:embed", id.to_string());
    Some(())
}

/// Number Word uses to tell drawings apart.
pub fn set_number(run: &mut Element, number: u32) -> Option<()> {
    frame_mut(run)?
        .child_mut("wp:docPr")?
        .set_attr("id", number.to_string());
    Some(())
}

pub fn number(run: &Element) -> Option<u32> {
    frame(run)?.child("wp:docPr")?.attr("id")?.parse().ok()
}

/// A run with a new picture in the text. It names its namespaces, because the document may not.
fn new_inline(image: &Image, relationship: &str, number: u32) -> String {
    let Image { width, height, .. } = image;
    let Crop {
        left,
        top,
        right,
        bottom,
    } = image.crop;
    format!(
        r#"<w:r xmlns:w="{W_NS}"><w:drawing><wp:inline xmlns:wp="{DRAWING_NS}/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{width}" cy="{height}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="{number}" name="Picture {number}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="{DRAWING_NS}/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="{DRAWING_NS}/main"><a:graphicData uri="{DRAWING_NS}/picture"><pic:pic xmlns:pic="{DRAWING_NS}/picture"><pic:nvPicPr><pic:cNvPr id="{number}" name="Picture {number}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="{relationship}"/><a:srcRect l="{left}" t="{top}" r="{right}" b="{bottom}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{width}" cy="{height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"#
    )
}

/// A run with a new picture.
pub fn new_run(image: &Image, relationship: &str, number: u32) -> String {
    let run = new_inline(image, relationship, number);
    if image.float.is_none() {
        return run;
    }
    let mut run = crate::xml::parse(&run).expect("written above");
    let frame = frame_mut(&mut run).expect("written above");
    float::place(frame, image.float.as_ref());
    run.to_xml()
}
