//! The markup of pictures that stand freely on the page, in front of or behind the text.

use bubu_docx_model::{Float, FloatAlign, Position, Reference};

use crate::xml::{Element, Node};

const INLINE: &str = "wp:inline";
const ANCHOR: &str = "wp:anchor";

/// The part of a drawing that says how it stands on the page.
pub fn frame(run: &Element) -> Option<&Element> {
    frame_of(run.child("w:drawing")?)
}

pub fn frame_of(drawing: &Element) -> Option<&Element> {
    drawing.child(INLINE).or_else(|| drawing.child(ANCHOR))
}

pub fn frame_mut(run: &mut Element) -> Option<&mut Element> {
    run.child_mut("w:drawing")?
        .children
        .iter_mut()
        .find_map(|n| match n {
            Node::Element(e) if e.name == INLINE || e.name == ANCHOR => Some(e),
            _ => None,
        })
}

fn plain_text(e: &Element) -> String {
    let texts = e.children.iter().filter_map(|n| match n {
        Node::Text(text) => Some(text.trim()),
        _ => None,
    });
    texts.collect()
}

fn is_on(e: &Element, name: &str) -> bool {
    matches!(e.attr(name), Some("1" | "true"))
}

/// Where a picture is, as [`position_of`] says. Nothing if the text flows around it.
pub fn read(frame: &Element) -> Option<Option<Float>> {
    let float = position_of(frame)?;
    match float.is_some() && frame.child("wp:wrapNone").is_none() {
        true => None,
        false => Some(float),
    }
}

/// Where a drawing is: `Some(None)` in the text. Nothing for places in ways the editor does
/// not know.
pub fn position_of(frame: &Element) -> Option<Option<Float>> {
    if frame.name == INLINE {
        return Some(None);
    }
    let hidden = frame.child("wp:docPr").is_some_and(|p| is_on(p, "hidden"));
    if is_on(frame, "simplePos") || hidden {
        return None;
    }
    let position = |name| {
        let e = frame.child(name)?;
        let text = |name| e.child(name).map(plain_text);
        Some(Position {
            from: Reference::from_name(e.attr("relativeFrom")?)?,
            offset: match text("wp:posOffset") {
                Some(offset) => offset.parse().ok()?,
                None => 0,
            },
            align: match text("wp:align") {
                Some(align) => Some(FloatAlign::from_name(&align)?),
                None => {
                    e.child("wp:posOffset")?;
                    None
                }
            },
        })
    };
    Some(Some(Float {
        behind: is_on(frame, "behindDoc"),
        order: frame
            .attr("relativeHeight")
            .and_then(|n| n.parse().ok())
            .unwrap_or(0),
        x: position("wp:positionH")?,
        y: position("wp:positionV")?,
    }))
}

fn element(name: &str, attrs: &[(&str, &str)], children: Vec<Node>) -> Node {
    Node::Element(Element {
        name: name.into(),
        attrs: attrs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect(),
        children,
    })
}

fn position(name: &str, position: &Position) -> Node {
    let (kind, value) = match position.align {
        Some(align) => ("wp:align", align.name().to_string()),
        None => ("wp:posOffset", position.offset.to_string()),
    };
    let value = element(kind, &[], vec![Node::Text(value)]);
    element(name, &[("relativeFrom", position.from.name())], vec![value])
}

fn drop_children(frame: &mut Element, names: &[&str]) {
    let dropped = |n: &Node| matches!(n, Node::Element(e) if names.contains(&e.name.as_str()));
    frame.children.retain(|n| !dropped(n));
}

/// Sizes in percent of the page would win over the one that is being set.
pub fn drop_relative_size(frame: &mut Element) {
    drop_children(frame, &["wp14:sizeRelH", "wp14:sizeRelV"]);
}

/// Moves a drawing to another place, into the text or out of it.
pub fn place(frame: &mut Element, float: Option<&Float>) {
    let was_inline = frame.name == INLINE;
    // Only for one kind, or written anew.
    drop_children(
        frame,
        &[
            "wp:simplePos",
            "wp:positionH",
            "wp:positionV",
            "wp:wrapNone",
        ],
    );
    let Some(float) = float else {
        frame.name = INLINE.into();
        let known = ["distT", "distB", "distL", "distR"];
        frame
            .attrs
            .retain(|(k, _)| k.starts_with("xmlns") || known.contains(&k.as_str()));
        return;
    };
    frame.name = ANCHOR.into();
    if was_inline {
        for (name, value) in [
            ("distT", "0"),
            ("distB", "0"),
            ("distL", "114300"),
            ("distR", "114300"),
            ("simplePos", "0"),
            ("locked", "0"),
            ("layoutInCell", "1"),
            ("allowOverlap", "1"),
        ] {
            frame.set_attr(name, value.to_string());
        }
    }
    frame.set_attr("behindDoc", u8::from(float.behind).to_string());
    frame.set_attr("relativeHeight", float.order.to_string());

    let start = [
        element("wp:simplePos", &[("x", "0"), ("y", "0")], vec![]),
        position("wp:positionH", &float.x),
        position("wp:positionV", &float.y),
    ];
    frame.children.splice(0..0, start);
    let before = |n: &Node| {
        matches!(n, Node::Element(e) if matches!(
            e.name.as_str(),
            "wp:positionV" | "wp:extent" | "wp:effectExtent"
        ))
    };
    let at = frame.children.iter().rposition(before).map_or(0, |i| i + 1);
    frame
        .children
        .insert(at, element("wp:wrapNone", &[], vec![]));
}
