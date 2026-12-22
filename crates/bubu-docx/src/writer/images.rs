use std::collections::{BTreeMap, BTreeSet, HashMap};

use bubu_docx_model::{visit_paragraphs, Block, Image, Inline};

use crate::image_file::ImageFormat;
use crate::package::Package;
use crate::picture::{self, Picture};
use crate::xml::{self, Element};
use crate::DocxError;

/// Pictures by the path they will have inside the package.
pub type Images = BTreeMap<String, Vec<u8>>;

/// Writes pictures, once the package holds all of them.
pub struct Pictures {
    /// Path to relationship id.
    relationships: HashMap<String, String>,
    used: BTreeSet<u32>,
    next: u32,
}

impl Pictures {
    /// Adds the pictures that `blocks` use and the part at `path` does not know yet.
    pub fn new(
        package: &mut Package,
        path: &str,
        root: &Element,
        blocks: &[Block],
        images: &Images,
    ) -> Result<Self, DocxError> {
        let known = package.images(path)?;
        let mut relationships: HashMap<String, String> =
            known.into_iter().map(|(id, image)| (image, id)).collect();

        let mut wanted = BTreeSet::new();
        visit_paragraphs(blocks, &mut |p| {
            for inline in &p.content {
                if let Inline::Image(image) = inline {
                    wanted.insert(image.id.as_str());
                }
            }
        });
        for id in wanted {
            if relationships.contains_key(id) {
                continue;
            }
            // Copied from the text into a header, or the other way around.
            let head = package.bytes(id, 16)?.unwrap_or_default();
            if ImageFormat::detect(&head).is_some() || package.is_added(id) {
                let relationship = package.add_relationship(path, "image", id)?;
                relationships.insert(id.to_string(), relationship);
                continue;
            }
            // Never save a document that lost a picture.
            let data = images.get(id).ok_or(DocxError::MissingImage)?;
            let format = ImageFormat::detect(data).ok_or(DocxError::MissingImage)?;
            let relationship = package.add_image(path, id, format.mime(), data.clone())?;
            relationships.insert(id.to_string(), relationship);
        }
        Ok(Pictures {
            relationships,
            used: BTreeSet::new(),
            next: highest_number(root) + 1,
        })
    }

    pub fn write(&mut self, image: &Image) -> String {
        self.changed(image).unwrap_or_else(|| {
            let number = self.take_number();
            let relationship = &self.relationships[&image.id];
            picture::new_run(image, relationship, number)
        })
    }

    /// The run the picture was read from, brought up to date.
    fn changed(&mut self, image: &Image) -> Option<String> {
        if image.xml.is_empty() {
            return None;
        }
        let mut run = xml::parse(&image.xml).ok()?;
        let old = Picture::read(&run)?;
        let mut changed = false;
        if (old.width, old.height, old.crop, &old.float)
            != (image.width, image.height, image.crop, &image.float)
        {
            picture::update(&mut run, image)?;
            changed = true;
        }
        let relationship = &self.relationships[&image.id];
        if old.relationship != *relationship {
            picture::set_relationship(&mut run, relationship)?;
            changed = true;
        }
        // A copied picture needs a number of its own.
        if let Some(number) = picture::number(&run) {
            if !self.used.insert(number) {
                let number = self.take_number();
                picture::set_number(&mut run, number)?;
                changed = true;
            }
        }
        Some(if changed {
            run.to_xml()
        } else {
            image.xml.clone()
        })
    }

    fn take_number(&mut self) -> u32 {
        let number = self.next;
        self.next += 1;
        self.used.insert(number);
        number
    }
}

fn highest_number(e: &Element) -> u32 {
    let own = match e.name.as_str() {
        "wp:docPr" => e.attr("id").and_then(|id| id.parse().ok()),
        _ => None,
    };
    let inner = e.elements().map(highest_number).max();
    // Word's own numbers can be anywhere up to i32::MAX.
    own.max(inner).unwrap_or(0).min(i32::MAX as u32 - 1_000_000)
}
