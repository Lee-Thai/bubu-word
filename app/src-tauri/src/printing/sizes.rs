//! Pages of different sizes in one PDF. The webview can only print on one size of paper, so
//! all sheets stand in the top left corner of one that is large enough. The rest of the
//! paper is cut off here.

use lopdf::{Document, Object};

/// Width and height of a page in twips.
pub type Size = (u32, u32);

pub fn is_mixed(sizes: &[Size]) -> bool {
    sizes.iter().any(|size| *size != sizes[0])
}

/// Gives every page of a PDF its own size. Leaves the file alone when all are the same.
pub fn cut_pages(pdf: Vec<u8>, sizes: &[Size]) -> Result<Vec<u8>, String> {
    if !is_mixed(sizes) {
        return Ok(pdf);
    }
    let mut document = Document::load_mem(&pdf).map_err(|e| e.to_string())?;
    let pages = document.get_pages();
    if pages.len() != sizes.len() {
        return Err(format!("{} pages for {} sheets", pages.len(), sizes.len()));
    }
    for (id, (width, height)) in pages.into_values().zip(sizes) {
        let [left, _, _, top] = media_box(&document, id).ok_or("a page without a size")?;
        let points = |twips: u32| twips as f64 / 20.0;
        let cut: Vec<Object> = [left, top - points(*height), left + points(*width), top]
            .into_iter()
            .map(Object::Real)
            .collect();
        let page = document.get_dictionary_mut(id).map_err(|e| e.to_string())?;
        for name in ["CropBox", "BleedBox", "TrimBox", "ArtBox"] {
            page.remove(name.as_bytes());
        }
        page.set("MediaBox", cut);
    }
    let mut out = Vec::new();
    document.save_to(&mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

/// Pages can take their size over from a group of pages above them.
fn media_box(document: &Document, page: lopdf::ObjectId) -> Option<[f64; 4]> {
    /// Broken files could have groups in a circle.
    const DEEPEST: usize = 32;
    let mut node = document.get_dictionary(page).ok()?;
    for _ in 0..DEEPEST {
        if let Ok(found) = node.get(b"MediaBox") {
            let (_, found) = document.dereference(found).ok()?;
            let sides: Option<Vec<f64>> = found
                .as_array()
                .ok()?
                .iter()
                .map(|side| {
                    document
                        .dereference(side)
                        .ok()?
                        .1
                        .as_float()
                        .ok()
                        .map(f64::from)
                })
                .collect();
            return sides?.try_into().ok();
        }
        let parent = node.get(b"Parent").ok()?.as_reference().ok()?;
        node = document.get_dictionary(parent).ok()?;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::dictionary;

    const A4: Size = (11906, 16838);
    const TURNED: Size = (16838, 11906);

    /// Empty pages on square paper, whose size is given for all at once.
    fn printed(count: usize) -> Vec<u8> {
        let mut document = Document::with_version("1.5");
        let group = document.new_object_id();
        let kids: Vec<Object> = (0..count)
            .map(|_| {
                document
                    .add_object(dictionary! { "Type" => "Page", "Parent" => group })
                    .into()
            })
            .collect();
        document.objects.insert(
            group,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Kids" => kids, "Count" => count as i64,
                "MediaBox" => vec![0.into(), 0.into(), 842.into(), 842.into()],
            }),
        );
        let root = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => group });
        document.trailer.set("Root", root);
        let mut out = Vec::new();
        document.save_to(&mut out).unwrap();
        out
    }

    #[test]
    fn gives_every_page_its_own_size() {
        let cut = cut_pages(printed(3), &[A4, TURNED, A4]).unwrap();
        let document = Document::load_mem(&cut).unwrap();
        let boxes: Vec<[f64; 4]> = document
            .get_pages()
            .into_values()
            .map(|id| media_box(&document, id).unwrap())
            .collect();
        let near = |found: [f64; 4], wanted: [f64; 4]| {
            assert!(
                found.iter().zip(wanted).all(|(a, b)| (a - b).abs() < 0.01),
                "{found:?} is not {wanted:?}"
            );
        };
        near(boxes[0], [0.0, 0.1, 595.3, 842.0]);
        near(boxes[1], [0.0, 246.7, 841.9, 842.0]);
        near(boxes[2], boxes[0]);
    }

    #[test]
    fn leaves_pages_of_one_size_alone() {
        let pdf = b"not even looked at".to_vec();
        assert_eq!(cut_pages(pdf.clone(), &[A4, A4]).unwrap(), pdf);
        assert_eq!(cut_pages(pdf.clone(), &[]).unwrap(), pdf);
    }

    #[test]
    fn reports_missing_pages_and_broken_files() {
        assert!(cut_pages(printed(1), &[A4, TURNED]).is_err());
        assert!(cut_pages(b"broken".to_vec(), &[A4, TURNED]).is_err());
    }
}
