//! Headers, footers and the settings of sections.
//!
//! Every section but the last ends with a block that holds what it says.

use std::collections::BTreeMap;

use bubu_docx_model::{
    Block, HeaderFooter, NumberFormat, PageSetup, Pages, Region, Section, SectionStart,
};

use super::props::{int, is_on, positive, Theme};
use super::{body, part_context};
use crate::package::Package;
use crate::xml::{Element, Node};
use crate::DocxError;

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
fn sections(body: &Element) -> impl Iterator<Item = &Element> {
    let inner = body.elements().filter(|e| e.name == "w:p");
    let inner = inner.filter_map(|p| p.child("w:pPr")?.child("w:sectPr"));
    inner.chain(body.child("w:sectPr"))
}

/// The headers and footers a section refers to, with the ids of their relationships.
pub fn references(section: &Element) -> impl Iterator<Item = (Region, Pages, &str)> {
    section.elements().filter_map(|e| {
        let (region, ..) = REGIONS.into_iter().find(|r| r.1 == e.name)?;
        let kind = e.attr("w:type").unwrap_or("default");
        let (pages, _) = PAGES.into_iter().find(|p| p.1 == kind)?;
        Some((region, pages, e.attr("r:id")?))
    })
}

/// Everything the sections of a document refer to.
pub fn read_headers(
    package: &mut Package,
    document: &str,
    body: &Element,
    theme: &Theme,
) -> Result<Headers, DocxError> {
    let mut headers = Headers::default();
    for (_, _, id) in sections(body).flat_map(references) {
        if headers.paths.contains_key(id) {
            continue;
        }
        let Some(path) = package.target(document, id)? else {
            continue;
        };
        if !headers.blocks.contains_key(&path) {
            // A damaged header must not keep anyone from opening the document.
            let Ok(Some(root)) = package.part(&path) else {
                continue;
            };
            let context = part_context(package, &path, theme)?;
            let blocks = body::read_blocks(&unwrapped(&root), &context);
            headers.blocks.insert(path.clone(), blocks);
        }
        headers.paths.insert(id.to_string(), path);
    }
    Ok(headers)
}

/// Headers and footers of a package.
#[derive(Default)]
pub struct Headers {
    /// Paths of the parts by relationship id.
    pub paths: BTreeMap<String, String>,
    /// What is in a part.
    pub blocks: BTreeMap<String, Vec<Block>>,
}

impl Headers {
    /// Those that a section has itself. The first of a kind counts.
    fn of(&self, section: &Element) -> Vec<HeaderFooter> {
        let mut found: Vec<HeaderFooter> = Vec::new();
        for (region, pages, id) in references(section) {
            let Some(path) = self.paths.get(id) else {
                continue;
            };
            if found.iter().any(|h| (h.region, h.pages) == (region, pages)) {
                continue;
            }
            found.push(HeaderFooter {
                region,
                pages,
                blocks: self.blocks[path].clone(),
                part: Some(path.clone()),
            });
        }
        // The order in the file says nothing.
        found.sort_by_key(|h| (h.region as u8, h.pages as u8));
        found
    }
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

/// The last section of a document, which is not in any of its blocks.
pub fn read_last_section(body: &Element, headers: &Headers) -> Section {
    let section = body.child("w:sectPr");
    section.map_or_else(Section::default, |s| read_section(s, headers))
}

pub fn read_section(section: &Element, headers: &Headers) -> Section {
    Section {
        page: read_page(section),
        headers: headers.of(section),
    }
}

pub fn read_page(section: &Element) -> PageSetup {
    let default = PageSetup::default();
    let get = |element: &str, attr: &str, fallback: u32| {
        section
            .child(element)
            .and_then(|e| int(e.attr(attr)))
            // A negative margin only tells Word how headers overlap the text.
            .map(i32::unsigned_abs)
            .unwrap_or(fallback)
    };
    let numbers = section.child("w:pgNumType");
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
        start: match section.child("w:type").and_then(Element::val) {
            Some("continuous") => SectionStart::Continuous,
            Some("evenPage") => SectionStart::EvenPage,
            Some("oddPage") => SectionStart::OddPage,
            // There is only ever one column, so the next one is on the next page.
            _ => SectionStart::NextPage,
        },
    }
}
