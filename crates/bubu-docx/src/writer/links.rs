use std::collections::HashMap;

use bubu_docx_model::{visit_paragraphs, Block, Inline, Link};

use crate::package::Package;
use crate::xml::escape_attr;
use crate::DocxError;

const R_NS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/// Relationship ids by address.
pub struct Links(HashMap<String, String>);

impl Links {
    /// Adds the addresses that `blocks` link to and the part at `path` does not know yet.
    pub fn new(package: &mut Package, path: &str, blocks: &[Block]) -> Result<Self, DocxError> {
        let known = package.links(path)?;
        let mut ids: HashMap<String, String> =
            known.into_iter().map(|(id, url)| (url, id)).collect();
        let mut wanted = Vec::new();
        visit_paragraphs(blocks, &mut |p| {
            for inline in &p.content {
                if let Inline::Text(run) = inline {
                    wanted.extend(run.link.as_ref().and_then(|l| l.url.as_deref()));
                }
            }
        });
        for url in wanted {
            if !ids.contains_key(url) {
                let id = package.add_link(path, url)?;
                ids.insert(url.to_string(), id);
            }
        }
        Ok(Links(ids))
    }

    /// The start tag of `w:hyperlink`.
    pub fn open(&self, link: &Link) -> String {
        let mut out = String::from("<w:hyperlink");
        let mut attr = |name: &str, value: &str| {
            out.push_str(&format!(" {name}=\"{}\"", escape_attr(value)));
        };
        if let Some(id) = link.url.as_ref().and_then(|url| self.0.get(url)) {
            attr("xmlns:r", R_NS);
            attr("r:id", id);
        }
        if let Some(anchor) = &link.anchor {
            attr("w:anchor", anchor);
        }
        if let Some(tooltip) = &link.tooltip {
            attr("w:tooltip", tooltip);
        }
        attr("w:history", "1");
        for (name, value) in &link.extra {
            attr(name, value);
        }
        out.push('>');
        out
    }
}
