use bubu_docx_model::PageSetup;

use crate::schema_order::{self, local_name};
use crate::xml::{self, Element, Node};

const R_NS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/// Brings section properties up to date. Only what the user changed is written, to every
/// section, because the editor shows the document as one.
pub struct Sections {
    old: PageSetup,
    new: PageSetup,
    /// New headers and footers: element name, type and relationship id. They belong to the
    /// first section, from which the others take them over.
    references: Vec<(&'static str, &'static str, String)>,
    is_first: bool,
}

impl Sections {
    pub fn new(
        old: PageSetup,
        new: PageSetup,
        references: Vec<(&'static str, &'static str, String)>,
    ) -> Self {
        Sections {
            old,
            new,
            references,
            is_first: true,
        }
    }

    /// For parts without sections of their own.
    pub fn unchanged() -> Self {
        Sections::new(PageSetup::default(), PageSetup::default(), vec![])
    }

    /// The section properties in `xml`, changed as needed.
    pub fn update(&mut self, xml: &str) -> String {
        if self.old == self.new && self.references.is_empty() {
            return xml.to_string();
        }
        let Ok(mut section) = xml::parse(xml) else {
            return xml.to_string();
        };
        self.change(&mut section);
        section.to_xml()
    }

    /// The properties of the last section. A file may have none.
    pub fn last(&mut self, xml: Option<String>) -> String {
        match xml {
            Some(xml) => self.update(&xml),
            None if self.old == self.new && self.references.is_empty() => String::new(),
            None => self.update("<w:sectPr/>"),
        }
    }

    fn change(&mut self, section: &mut Element) {
        let Sections { old, new, .. } = *self;
        for (name, kind, id) in std::mem::take(&mut self.references) {
            section.children.retain(
                |n| !matches!(n, Node::Element(e) if e.name == name && e.attr("w:type") == Some(kind)),
            );
            let attrs = [("xmlns:r", R_NS), ("w:type", kind), ("r:id", &id)];
            let reference = Element {
                name: name.into(),
                attrs: attrs.map(|(k, v)| (k.into(), v.into())).to_vec(),
                children: vec![],
            };
            insert(section, reference);
        }
        change_paper(section, &old, &new);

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
        if self.is_first && old.number_start != new.number_start {
            let element = child(section, "w:pgNumType");
            element.attrs.retain(|(name, _)| name != "w:start");
            if let Some(start) = new.number_start {
                element.set_attr("w:start", start.to_string());
            }
            if element.attrs.is_empty() {
                remove(section, "w:pgNumType");
            }
        }
        self.is_first = false;
    }
}

/// A new kind of paper keeps the orientation of each section, unless that changed as well.
fn change_paper(section: &mut Element, old: &PageSetup, new: &PageSetup) {
    if (old.width, old.height) == (new.width, new.height) {
        return;
    }
    let sides = |p: &PageSetup| (p.width.min(p.height), p.width.max(p.height));
    let is_landscape = |p: &PageSetup| p.width > p.height;
    let element = child(section, "w:pgSz");
    let number = |name, fallback| {
        let value = element.attr(name).and_then(|v| v.parse().ok());
        value.unwrap_or(fallback)
    };
    let own = PageSetup {
        width: number("w:w", old.width),
        height: number("w:h", old.height),
        ..*old
    };
    let (short, long) = sides(if sides(old) == sides(new) { &own } else { new });
    let landscape = is_landscape(if is_landscape(old) == is_landscape(new) {
        &own
    } else {
        new
    });
    let (width, height) = if landscape {
        (long, short)
    } else {
        (short, long)
    };
    element.set_attr("w:w", width.to_string());
    element.set_attr("w:h", height.to_string());
    // The number of the paper in the printer would contradict the size.
    element
        .attrs
        .retain(|(name, _)| name != "w:orient" && name != "w:code");
    if landscape {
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
