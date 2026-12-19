mod common;

use bubu_docx::{
    blank_docx, new_image_path, read_docx_bytes, read_image, write_docx_bytes,
    write_docx_with_images, ImageFormat, Images,
};
use bubu_docx_model::{Block, Crop, Document, Image, Inline, OpaqueKind, Paragraph};
use common::{build, paragraphs, part, Parts};

const GIF: &str = "GIF89a\u{1}\0\u{1}\0\0\0\0";
const RELS: &str = r#"<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/a.gif"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="/word/media/b.emf"/><Relationship Id="r3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://x.test/c.png" TargetMode="External"/>"#;

fn drawing(rel: &str, rect: &str, transform: &str) -> String {
    format!(
        r#"<w:r><w:rPr><w:b/></w:rPr><w:drawing><wp:inline><wp:extent cx="914400" cy="457200"/><wp:docPr id="7" name="Ảnh" descr="mô tả"/><a:graphic><a:graphicData uri="u"><pic:pic><pic:blipFill><a:blip r:embed="{rel}"><a:extLst/></a:blip>{rect}<a:stretch/></pic:blipFill><pic:spPr><a:xfrm{transform}><a:ext cx="914400" cy="457200"/></a:xfrm><a:ln w="9"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"#
    )
}

fn file(body: &str) -> Vec<u8> {
    build(Parts {
        body,
        rels: RELS,
        files: &[("word/media/a.gif", GIF), ("word/media/b.emf", "EMF")],
        ..Parts::default()
    })
}

fn images(doc: &Document) -> Vec<Image> {
    let mut found = vec![];
    doc.visit_paragraphs(&mut |p| {
        for inline in &p.content {
            if let Inline::Image(image) = inline {
                found.push(image.clone());
            }
        }
    });
    found
}

fn image_mut(doc: &mut Document) -> &mut Image {
    let Block::Paragraph(p) = &mut doc.blocks[0] else {
        panic!("not a paragraph")
    };
    p.content
        .iter_mut()
        .find_map(|i| match i {
            Inline::Image(image) => Some(image),
            _ => None,
        })
        .unwrap()
}

#[test]
fn reads_a_picture_and_keeps_it_unchanged() {
    let xml = drawing("r1", r#"<a:srcRect l="10000" b="-500"/>"#, "");
    let base = file(&format!("<w:p>{xml}</w:p>"));
    let doc = read_docx_bytes(&base).unwrap();
    let image = &images(&doc)[0];
    assert_eq!(image.id, "word/media/a.gif");
    assert_eq!((image.width, image.height), (914_400, 457_200));
    let crop = Crop {
        left: 10_000,
        bottom: -500,
        ..Crop::default()
    };
    assert_eq!(image.crop, crop);
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert!(part(&saved, "word/document.xml").contains(&xml));
    assert_eq!(
        read_image(&saved, &image.id).unwrap().unwrap(),
        GIF.as_bytes()
    );
}

#[test]
fn pictures_it_cannot_show_stay_as_they_are() {
    let floating = drawing("r1", "", "").replace("wp:inline", "wp:anchor");
    let all = [
        drawing("r2", "", ""),
        drawing("r3", "", ""),
        drawing("r9", "", ""),
        drawing("r1", "", r#" rot="5400000""#),
        drawing("r1", r#"<a:srcRect l="60000" r="40000"/>"#, ""),
        floating,
    ];
    let base = file(&format!("<w:p>{}</w:p>", all.concat()));
    let doc = read_docx_bytes(&base).unwrap();
    for inline in &paragraphs(&doc)[0].content {
        assert!(matches!(inline, Inline::Opaque(o) if o.kind == OpaqueKind::Image));
    }
    let saved = part(&write_docx_bytes(&doc, &base).unwrap(), "word/document.xml");
    assert!(all.iter().all(|xml| saved.contains(xml)));
}

#[test]
fn only_pictures_can_be_read_by_path() {
    let base = file("<w:p/>");
    assert_eq!(read_image(&base, "word/document.xml").unwrap(), None);
    assert_eq!(read_image(&base, "word/media/none.png").unwrap(), None);
}

#[test]
fn a_new_size_and_crop_keep_the_rest() {
    let base = file(&format!("<w:p>{}</w:p>", drawing("r1", "", "")));
    let mut doc = read_docx_bytes(&base).unwrap();
    let image = image_mut(&mut doc);
    (image.width, image.height) = (100, 200);
    image.crop.top = 2500;
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert_eq!(xml.matches(r#"cx="100" cy="200""#).count(), 2);
    assert!(xml.contains(r#"</a:blip><a:srcRect t="2500"/><a:stretch/>"#));
    assert!(xml.contains(r#"descr="mô tả""#) && xml.contains(r#"<a:ln w="9"/>"#));
    let again = read_docx_bytes(&saved).unwrap();
    assert_eq!(images(&again)[0].crop.top, 2500);
}

#[test]
fn copies_get_numbers_of_their_own() {
    let base = file(&format!("<w:p>{}</w:p>", drawing("r1", "", "")));
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks.push(doc.blocks[0].clone());
    let xml = part(&write_docx_bytes(&doc, &base).unwrap(), "word/document.xml");
    assert!(xml.contains(r#"docPr id="7""#) && xml.contains(r#"docPr id="8""#));
}

#[test]
fn adds_new_pictures_once() {
    let base = blank_docx();
    let mut added = Images::new();
    let id = new_image_path(&base, &added, ImageFormat::Gif).unwrap();
    added.insert(id.clone(), GIF.as_bytes().to_vec());
    added.insert("word/media/unused.png".into(), vec![1]);
    let image = Image {
        id: id.clone(),
        width: 9525,
        height: 19050,
        ..Image::default()
    };
    let paragraph = Block::Paragraph(Paragraph {
        content: vec![Inline::Image(image.clone()), Inline::Image(image)],
        ..Paragraph::default()
    });
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![paragraph];

    let saved = write_docx_with_images(&doc, &base, &added).unwrap();
    let rels = part(&saved, "word/_rels/document.xml.rels");
    assert_eq!(rels.matches("/image\"").count(), 1);
    let types = part(&saved, "[Content_Types].xml");
    assert!(types.contains(r#"Extension="gif" ContentType="image/gif""#));
    let again = read_docx_bytes(&saved).unwrap();
    let found = images(&again);
    assert_eq!(found.len(), 2);
    assert_eq!((&found[0].id, found[0].height), (&id, 19050));
    assert_eq!(read_image(&saved, &id).unwrap().unwrap(), GIF.as_bytes());
    // Saving the saved file again changes nothing.
    let twice = write_docx_bytes(&again, &saved).unwrap();
    assert_eq!(read_docx_bytes(&twice).unwrap(), again);
    // The next picture does not take the place of this one.
    assert_ne!(
        new_image_path(&saved, &Images::new(), ImageFormat::Gif).unwrap(),
        id
    );
}

#[test]
fn never_saves_a_document_without_its_picture() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![Block::Paragraph(Paragraph {
        content: vec![Inline::Image(Image {
            id: "word/media/bubu1.png".into(),
            width: 1,
            height: 1,
            ..Image::default()
        })],
        ..Paragraph::default()
    })];
    assert!(write_docx_bytes(&doc, &base).is_err());
}
