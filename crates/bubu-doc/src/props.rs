//! Collects properties and writes them in the order Word insists on.

use std::collections::BTreeMap;

/// Children of `w:rPr`.
pub const RUN: &[&str] = &[
    "w:ins",
    "w:del",
    "w:rStyle",
    "w:rFonts",
    "w:b",
    "w:bCs",
    "w:i",
    "w:iCs",
    "w:caps",
    "w:smallCaps",
    "w:strike",
    "w:dstrike",
    "w:outline",
    "w:shadow",
    "w:emboss",
    "w:imprint",
    "w:noProof",
    "w:vanish",
    "w:webHidden",
    "w:color",
    "w:spacing",
    "w:w",
    "w:kern",
    "w:position",
    "w:sz",
    "w:szCs",
    "w:highlight",
    "w:u",
    "w:bdr",
    "w:shd",
    "w:vertAlign",
    "w:rtl",
    "w:cs",
    "w:lang",
];

/// Children of `w:pPr`, with those of nested elements after a slash.
pub const PARAGRAPH: &[&str] = &[
    "w:pStyle",
    "w:keepNext",
    "w:keepLines",
    "w:pageBreakBefore",
    "w:framePr",
    "w:widowControl",
    "w:numPr/w:ilvl",
    "w:numPr/w:numId",
    "w:suppressLineNumbers",
    "w:pBdr/w:top",
    "w:pBdr/w:left",
    "w:pBdr/w:bottom",
    "w:pBdr/w:right",
    "w:pBdr/w:between",
    "w:pBdr/w:bar",
    "w:shd",
    "w:tabs",
    "w:suppressAutoHyphens",
    "w:bidi",
    "w:adjustRightInd",
    "w:snapToGrid",
    "w:spacing",
    "w:ind",
    "w:contextualSpacing",
    "w:mirrorIndents",
    "w:jc",
    "w:outlineLvl",
];

/// Name under which [`Props`] keeps the content of an element instead of an attribute.
const CONTENT: &str = "";

#[derive(Clone)]
pub struct Props {
    order: &'static [&'static str],
    elements: BTreeMap<usize, Vec<(&'static str, String)>>,
}

impl Props {
    pub fn new(order: &'static [&'static str]) -> Props {
        Props {
            order,
            elements: BTreeMap::new(),
        }
    }

    fn index(&self, name: &str) -> usize {
        let found = self.order.iter().position(|n| *n == name);
        found.expect("every property has a place in the order")
    }

    pub fn attr(&mut self, name: &str, attr: &'static str, value: impl ToString) {
        let index = self.index(name);
        let attrs = self.elements.entry(index).or_default();
        attrs.retain(|(n, _)| *n != attr);
        attrs.push((attr, value.to_string()));
    }

    pub fn drop_attr(&mut self, name: &str, attr: &str) {
        let index = self.index(name);
        if let Some(attrs) = self.elements.get_mut(&index) {
            attrs.retain(|(n, _)| *n != attr);
            if attrs.is_empty() {
                self.elements.remove(&index);
            }
        }
    }

    pub fn val(&mut self, name: &str, value: impl ToString) {
        self.attr(name, "w:val", value);
    }

    pub fn flag(&mut self, name: &str, on: bool) {
        let index = self.index(name);
        let attrs = match on {
            true => vec![],
            false => vec![("w:val", "0".to_string())],
        };
        self.elements.insert(index, attrs);
    }

    /// Replaces all attributes.
    pub fn attrs(&mut self, name: &str, attrs: Vec<(&'static str, String)>) {
        let index = self.index(name);
        self.elements.insert(index, attrs);
    }

    pub fn content(&mut self, name: &str, xml: String) {
        self.attrs(name, vec![(CONTENT, xml)]);
    }

    pub fn remove(&mut self, name: &str) {
        let index = self.index(name);
        self.elements.remove(&index);
    }

    pub fn get(&self, name: &str, attr: &str) -> Option<&str> {
        let attrs = self.elements.get(&self.index(name))?;
        let found = attrs.iter().find(|(n, _)| *n == attr);
        found.map(|(_, value)| value.as_str())
    }

    /// Whether a switch is set, and to what.
    pub fn is_on(&self, name: &str) -> Option<bool> {
        let attrs = self.elements.get(&self.index(name))?;
        Some(!attrs.iter().any(|(_, value)| value == "0"))
    }

    pub fn is_empty(&self) -> bool {
        self.elements.is_empty()
    }

    pub fn to_xml(&self) -> String {
        let mut out = String::new();
        let mut open: Option<&str> = None;
        for (index, attrs) in &self.elements {
            let name = self.order[*index];
            let (parent, name) = match name.split_once('/') {
                Some((parent, name)) => (Some(parent), name),
                None => (None, name),
            };
            if parent != open {
                if let Some(open) = open {
                    out.push_str(&format!("</{open}>"));
                }
                if let Some(parent) = parent {
                    out.push_str(&format!("<{parent}>"));
                }
                open = parent;
            }
            out.push_str(&format!("<{name}"));
            let mut content = None;
            for (attr, value) in attrs {
                match *attr {
                    CONTENT => content = Some(value),
                    attr => out.push_str(&format!(" {attr}=\"{}\"", escape(value))),
                }
            }
            match content {
                Some(content) => out.push_str(&format!(">{content}</{name}>")),
                None => out.push_str("/>"),
            }
        }
        if let Some(open) = open {
            out.push_str(&format!("</{open}>"));
        }
        out
    }
}

/// Text for XML. Characters XML cannot hold are left out.
pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\t' => out.push('\t'),
            c if c < ' ' || matches!(c, '\u{fffe}' | '\u{ffff}') => {}
            c => out.push(c),
        }
    }
    out
}
