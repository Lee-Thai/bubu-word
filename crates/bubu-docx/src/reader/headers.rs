//! Headers, footers and the settings of sections.
//!
//! The editor shows a document as one section. It gets the paper and the headers of the
//! last one, with what that section takes over from those before it.

use bubu_docx_model::{HeaderFooter, NumberFormat, PageSetup, Pages, Region};

use super::props::{int, is_on, positive, ThemeFonts};
use super::{body, part_context};
use crate::package::Package;
use crate::xml::{Element, Node};
use crate::DocxError;

/// A header or footer and the part it was read from.
pub struct Stored {
    pub path: String,
    pub content: HeaderFooter,
}

pub const REGIONS: [(Region, &str, &str); 2] = [
    (Region::Header, "w:headerReference", "header"),
    (Region::Footer, "w:footerReference", "footer"),
];
pub const PAGES: [(Pages, &str); 3] = [
    (Pages::Default, "default"),
    (Pages::First, "first"),
    (Pages::Even, "even"),
];

/// Section properties in the order of the document.
fn sections(body: &Element) -> Vec<&Element> {
    let inner = body
        .elements()
        .filter(|e| e.name == "w:p")
        .filter_map(|p| p.child("w:pPr")?.child("w:sectPr"));
    inner.chain(body.child("w:sectPr")).collect()
}

pub fn read_headers(
    package: &mut Package,
    document: &str,
    body: &Element,
    fonts: &ThemeFonts,
) -> Result<Vec<Stored>, DocxError> {
    let sections = sections(body);
    let mut found = Vec::new();
    for (region, reference, _) in REGIONS {
        for (pages, kind) in PAGES {
            // A section without one uses that of the section before.
            let id = sections.iter().rev().find_map(|section| {
                let mut all = section.elements().filter(|e| e.name == reference);
                let of_kind = |e: &&Element| e.attr("w:type").unwrap_or("default") == kind;
                all.find(of_kind)?.attr("r:id")
            });
            let Some(id) = id else { continue };
            let Some(path) = package.target(document, id)? else {
                continue;
            };
            // A damaged header must not keep anyone from opening the document.
            let Ok(Some(root)) = package.part(&path) else {
                continue;
            };
            let context = part_context(package, &path, fonts)?;
            let blocks = body::read_blocks(&unwrapped(&root), &context);
            found.push(Stored {
                path,
                content: HeaderFooter {
                    region,
                    pages,
                    blocks,
                },
            });
        }
    }
    Ok(found)
}

/// Word puts ready-made page numbers into a container of the gallery they come from.
/// Without it, the paragraphs inside can be edited like all others.
fn unwrapped(e: &Element) -> Element {
    let mut children = Vec::new();
    for node in &e.children {
        match node {
            Node::Element(child) if is_gallery(child) => {
                let content = child.child("w:sdtContent").map(unwrapped);
                children.extend(content.unwrap_or_default().children);
            }
            node => children.push(node.clone()),
        }
    }
    Element {
        name: e.name.clone(),
        attrs: e.attrs.clone(),
        children,
    }
}

fn is_gallery(e: &Element) -> bool {
    e.name == "w:sdt"
        && e.child("w:sdtPr")
            .is_some_and(|p| p.child("w:docPartObj").is_some())
}

pub fn read_page(body: &Element) -> PageSetup {
    let default = PageSetup::default();
    let sections = sections(body);
    let Some(section) = sections.last() else {
        return default;
    };
    let get = |element: &str, attr: &str, fallback: u32| {
        section
            .child(element)
            .and_then(|e| int(e.attr(attr)))
            // A negative margin only tells Word how headers overlap the text.
            .map(i32::unsigned_abs)
            .unwrap_or(fallback)
    };
    // Pages are counted from the first section on.
    let numbers = sections[0].child("w:pgNumType");
    PageSetup {
        width: get("w:pgSz", "w:w", default.width).max(1440),
        height: get("w:pgSz", "w:h", default.height).max(1440),
        margin_top: get("w:pgMar", "w:top", default.margin_top),
        margin_right: get("w:pgMar", "w:right", default.margin_right),
        margin_bottom: get("w:pgMar", "w:bottom", default.margin_bottom),
        margin_left: get("w:pgMar", "w:left", default.margin_left),
        gutter: get("w:pgMar", "w:gutter", default.gutter),
        header_distance: get("w:pgMar", "w:header", default.header_distance),
        footer_distance: get("w:pgMar", "w:footer", default.footer_distance),
        title_page: section.child("w:titlePg").is_some_and(|e| is_on(e.val())),
        number_start: numbers.and_then(|n| positive(n.attr("w:start"))),
        number_format: match numbers.and_then(|n| n.attr("w:fmt")) {
            Some("lowerRoman") => NumberFormat::LowerRoman,
            Some("upperRoman") => NumberFormat::UpperRoman,
            Some("lowerLetter") => NumberFormat::LowerLetter,
            Some("upperLetter") => NumberFormat::UpperLetter,
            _ => NumberFormat::Decimal,
        },
    }
}
