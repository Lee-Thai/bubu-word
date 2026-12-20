//! Puts headers and footers onto the pages of a PDF.
//!
//! Webviews cannot repeat them on every page with the right numbers. So the text is
//! printed first, which tells how many pages there are, and then one page of headers for
//! each of them. Both have the same paper, and the second is laid over the first.

use lopdf::{dictionary, Dictionary, Document, Object, ObjectId, Result, Stream};

const NAME: &str = "BubuHeaders";

pub fn page_count(pdf: &[u8]) -> Result<usize> {
    Ok(Document::load_mem(pdf)?.get_pages().len())
}

/// Lays every page of `headers` over the same page of `text`.
pub fn stamp(text: &[u8], headers: &[u8]) -> Result<Vec<u8>> {
    let mut text = Document::load_mem(text)?;
    let mut headers = Document::load_mem(headers)?;
    headers.renumber_objects_with(text.max_id + 1);

    let mut forms = Vec::new();
    for page in headers.page_iter() {
        let attrs = dictionary! {
            "Type" => "XObject",
            "Subtype" => "Form",
            "BBox" => inherited(&headers, page, b"MediaBox").ok_or(lopdf::Error::DictKey("MediaBox".into()))?,
            "Resources" => inherited(&headers, page, b"Resources").unwrap_or_else(|| Dictionary::new().into()),
        };
        let mut form = Stream::new(attrs, headers.get_page_content(page));
        form.compress()?;
        forms.push(form);
    }
    text.max_id = headers.max_id;
    let pages: Vec<ObjectId> = text.page_iter().collect();
    // Everything the headers use. Their own pages are dropped below, as nothing uses them.
    text.objects.append(&mut headers.objects);
    for (page, form) in pages.into_iter().zip(forms) {
        let form = text.add_object(form);
        add_form(&mut text, page, form)?;
    }
    text.prune_objects();
    let mut out = Vec::new();
    text.save_to(&mut out)?;
    Ok(out)
}

/// Draws `form` after everything else on a page, in the plain coordinates of the page.
fn add_form(doc: &mut Document, page: ObjectId, form: ObjectId) -> Result<()> {
    // Pages often share resources, so this one gets a copy.
    let mut resources = resolved(doc, inherited(doc, page, b"Resources"));
    let mut forms = resolved(doc, resources.get(b"XObject").ok().cloned());
    forms.set(NAME, form);
    resources.set("XObject", forms);
    // Webviews paint their paper white. Multiplied, that leaves the text below visible.
    let mut states = resolved(doc, resources.get(b"ExtGState").ok().cloned());
    states.set(
        NAME,
        dictionary! { "Type" => "ExtGState", "BM" => "Multiply" },
    );
    resources.set("ExtGState", states);

    let before = doc.add_object(Stream::new(Dictionary::new(), b"q\n".to_vec()));
    let draw = format!("\nQ\nq /{NAME} gs /{NAME} Do Q\n");
    let after = doc.add_object(Stream::new(Dictionary::new(), draw.into_bytes()));
    let mut contents = vec![before];
    contents.extend(doc.get_page_contents(page));
    contents.push(after);

    let page = doc.get_dictionary_mut(page)?;
    page.set("Resources", resources);
    let contents = contents.into_iter().map(Object::Reference).collect();
    page.set("Contents", Object::Array(contents));
    Ok(())
}

/// A property of a page, which it can also get from the groups it is in.
fn inherited(doc: &Document, page: ObjectId, key: &[u8]) -> Option<Object> {
    let mut node = doc.get_dictionary(page).ok()?;
    // Deep enough for any sane file, and an end for those that go in circles.
    for _ in 0..64 {
        if let Ok(value) = node.get(key) {
            return Some(value.clone());
        }
        node = doc
            .get_dictionary(node.get(b"Parent").ok()?.as_reference().ok()?)
            .ok()?;
    }
    None
}

fn resolved(doc: &Document, object: Option<Object>) -> Dictionary {
    object
        .as_ref()
        .and_then(|o| doc.dereference(o).ok())
        .and_then(|(_, o)| o.as_dict().ok())
        .cloned()
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Pages that share their resources and paper, as printers write them.
    fn pdf(pages: &[&str]) -> Vec<u8> {
        let mut doc = Document::with_version("1.4");
        let root = doc.new_object_id();
        let font = doc.add_object(
            dictionary! { "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica" },
        );
        let kids: Vec<Object> = pages
            .iter()
            .map(|content| {
                let content =
                    doc.add_object(Stream::new(Dictionary::new(), content.as_bytes().to_vec()));
                let page =
                    dictionary! { "Type" => "Page", "Parent" => root, "Contents" => content };
                doc.add_object(page).into()
            })
            .collect();
        doc.objects.insert(
            root,
            dictionary! {
                "Type" => "Pages",
                "Count" => kids.len() as i64,
                "Kids" => kids,
                "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
                "Resources" => dictionary! { "Font" => dictionary! { "F1" => font } },
            }
            .into(),
        );
        let catalog = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => root });
        doc.trailer.set("Root", catalog);
        let mut out = Vec::new();
        doc.save_to(&mut out).unwrap();
        out
    }

    fn header_of(doc: &Document, page: ObjectId) -> Vec<u8> {
        let resources = resolved(doc, inherited(doc, page, b"Resources"));
        assert!(resources.has(b"Font"));
        let states = resolved(doc, resources.get(b"ExtGState").ok().cloned());
        let state = resolved(doc, states.get(NAME.as_bytes()).ok().cloned());
        assert_eq!(state.get(b"BM").unwrap().as_name().unwrap(), b"Multiply");
        let forms = resolved(doc, resources.get(b"XObject").ok().cloned());
        let form = forms.get(NAME.as_bytes()).unwrap().as_reference().unwrap();
        let form = doc.get_object(form).unwrap().as_stream().unwrap();
        assert!(resolved(doc, form.dict.get(b"Resources").ok().cloned()).has(b"Font"));
        assert_eq!(form.dict.get(b"BBox").unwrap().as_array().unwrap().len(), 4);
        form.decompressed_content().unwrap_or(form.content.clone())
    }

    #[test]
    fn every_page_gets_its_own_header() {
        let text = pdf(&["(a) Tj", "(b) Tj"]);
        let stamped = stamp(&text, &pdf(&["(1) Tj", "(2) Tj", "(3) Tj"])).unwrap();
        assert_eq!(page_count(&text).unwrap(), 2);
        let doc = Document::load_mem(&stamped).unwrap();
        let pages: Vec<ObjectId> = doc.page_iter().collect();
        assert_eq!(pages.len(), 2);
        for (page, (body, header)) in pages
            .iter()
            .zip([("(a) Tj", "(1) Tj"), ("(b) Tj", "(2) Tj")])
        {
            let content = String::from_utf8(doc.get_page_content(*page)).unwrap();
            assert!(
                content.starts_with('q') && content.contains(body),
                "{content}"
            );
            assert!(content.trim_end().ends_with("Do Q"), "{content}");
            assert!(String::from_utf8(header_of(&doc, *page))
                .unwrap()
                .contains(header));
        }
    }

    #[test]
    fn refuses_what_is_no_pdf() {
        assert!(page_count(b"nope").is_err());
        assert!(stamp(&pdf(&["a"]), b"").is_err());
    }
}
