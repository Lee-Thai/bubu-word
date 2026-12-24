//! Brings the properties of sections up to date. What the user did not change stays as it is.

use bubu_docx_model::{PageSetup, Pages, Region, SectionStart};

use crate::reader::headers::{read_page, references, PAGES, REGIONS};
use crate::schema_order::{self, local_name};
use crate::xml::{self, Element, Node};

const R_NS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/// A header or footer that a section has itself.
pub struct Reference {
    pub region: Region,
    pub pages: Pages,
    /// Id of its relationship.
    pub id: String,
}

/// `xml` with the settings in `page`. Of the headers, only those in `wanted` stay. `is_known`
/// tells whether a header could be read, because the others are left alone.
pub fn update(
    xml: &str,
    page: &PageSetup,
    wanted: &[Reference],
    is_known: impl Fn(&str) -> bool,
) -> String {
    let Ok(mut section) = xml::parse(xml) else {
        return xml.to_string();
    };
    let old = read_page(&section);
    let found: Vec<(Region, Pages, String)> = references(&section)
        .map(|(region, pages, id)| (region, pages, id.to_string()))
        .collect();
    let wants = |region, pages, id: &str| {
        let mut all = wanted.iter();
        all.any(|w| (w.region, w.pages) == (region, pages) && w.id == id)
    };
    let mut changed = old != *page;
    for (region, pages, id) in &found {
        let replaced = wanted
            .iter()
            .any(|w| (w.region, w.pages) == (*region, *pages));
        if !wants(*region, *pages, id) && (replaced || is_known(id)) {
            remove_reference(&mut section, *region, *pages);
            changed = true;
        }
    }
    for reference in wanted {
        let is_there = references(&section)
            .any(|(region, pages, id)| wants(region, pages, id) && id == reference.id);
        if !is_there {
            insert(&mut section, reference_element(reference));
            changed = true;
        }
    }
    if !changed {
        return xml.to_string();
    }
    change_page(&mut section, &old, page);
    section.to_xml()
}

/// The properties of a new section, which are those of the one after it.
pub fn copy(xml: &str) -> String {
    let Ok(mut section) = xml::parse(xml) else {
        return xml.to_string();
    };
    for (_, name, _) in REGIONS {
        remove(&mut section, name);
    }
    section.to_xml()
}

fn names(region: Region, pages: Pages) -> (&'static str, &'static str) {
    let (_, name, _) = REGIONS
        .into_iter()
        .find(|r| r.0 == region)
        .expect("every region is listed");
    let (_, kind) = PAGES
        .into_iter()
        .find(|p| p.0 == pages)
        .expect("every kind of page is listed");
    (name, kind)
}

fn remove_reference(section: &mut Element, region: Region, pages: Pages) {
    let (name, kind) = names(region, pages);
    let is_it = |e: &Element| e.name == name && e.attr("w:type").unwrap_or("default") == kind;
    section
        .children
        .retain(|n| !matches!(n, Node::Element(e) if is_it(e)));
}

fn reference_element(reference: &Reference) -> Element {
    let (name, kind) = names(reference.region, reference.pages);
    let attrs = [("xmlns:r", R_NS), ("w:type", kind), ("r:id", &reference.id)];
    Element {
        name: name.into(),
        attrs: attrs.map(|(k, v)| (k.into(), v.into())).to_vec(),
        children: vec![],
    }
}

fn change_page(section: &mut Element, old: &PageSetup, new: &PageSetup) {
    if old.start != new.start {
        let start = match new.start {
            SectionStart::NextPage => "nextPage",
            SectionStart::Continuous => "continuous",
            SectionStart::EvenPage => "evenPage",
            SectionStart::OddPage => "oddPage",
        };
        child(section, "w:type").set_attr("w:val", start.into());
    }
    if (old.width, old.height) != (new.width, new.height) {
        change_paper(section, new);
    }
    let margins = [
        ("w:top", old.margin_top, new.margin_top),
        ("w:right", old.margin_right, new.margin_right),
        ("w:bottom", old.margin_bottom, new.margin_bottom),
        ("w:left", old.margin_left, new.margin_left),
        ("w:header", old.header_distance, new.header_distance),
        ("w:footer", old.footer_distance, new.footer_distance),
        ("w:gutter", old.gutter, new.gutter),
    ];
    if margins.iter().any(|(_, old, new)| old != new) {
        let element = child(section, "w:pgMar");
        for (name, old, new) in margins {
            // The schema wants all of them.
            if old != new || element.attr(name).is_none() {
                element.set_attr(name, new.to_string());
            }
        }
    }
    if old.title_page != new.title_page {
        remove(section, "w:titlePg");
        if new.title_page {
            child(section, "w:titlePg");
        }
    }
    if old.number_start != new.number_start {
        let element = child(section, "w:pgNumType");
        element.attrs.retain(|(name, _)| name != "w:start");
        if let Some(start) = new.number_start {
            element.set_attr("w:start", start.to_string());
        }
        if element.attrs.is_empty() {
            remove(section, "w:pgNumType");
        }
    }
}

fn change_paper(section: &mut Element, new: &PageSetup) {
    let element = child(section, "w:pgSz");
    element.set_attr("w:w", new.width.to_string());
    element.set_attr("w:h", new.height.to_string());
    // The number of the paper in the printer would contradict the size.
    element
        .attrs
        .retain(|(name, _)| name != "w:orient" && name != "w:code");
    if new.width > new.height {
        element.set_attr("w:orient", "landscape".into());
    }
}

fn remove(section: &mut Element, name: &str) {
    section
        .children
        .retain(|n| !matches!(n, Node::Element(e) if e.name == name));
}

/// The child with this name, added at its place when there is none.
fn child<'e>(section: &'e mut Element, name: &str) -> &'e mut Element {
    if section.child(name).is_none() {
        let element = Element {
            name: name.into(),
            ..Element::default()
        };
        insert(section, element);
    }
    section.child_mut(name).expect("it was just added")
}

fn insert(section: &mut Element, element: Element) {
    let rank = |name: &str| {
        let name = local_name(name);
        let order = schema_order::SECTION;
        order.iter().position(|n| *n == name).unwrap_or(order.len())
    };
    let own = rank(&element.name);
    let after = |n: &Node| matches!(n, Node::Element(e) if rank(&e.name) > own);
    let at = section.children.iter().position(after);
    let at = at.unwrap_or(section.children.len());
    section.children.insert(at, Node::Element(element));
}
