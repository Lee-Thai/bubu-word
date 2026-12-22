mod common;

use bubu_docx::{
    blank_docx, new_image_path, read_docx_bytes, read_image, write_docx_bytes,
    write_docx_with_images, ImageFormat, Images,
};
use bubu_docx_model::{
    Block, Crop, Document, Float, FloatAlign, Image, Inline, OpaqueKind, Paragraph, Position,
    Reference,
};
use common::{build, paragraphs, part, Parts};

const GIF: &str = "GIF89a\u{1}\0\u{1}\0\0\0\0";
const RELS: &str = r#"<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/a.gif"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="/word/media/b.emf"/><Relationship Id="r3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://x.test/c.png" TargetMode="External"/>"#;

fn drawing(rel: &str, rect: &str, transform: &str) -> String {
    format!(
        r#"<w:r><w:rPr><w:b/></w:rPr><w:drawing><wp:inline><wp:extent cx="914400" cy="457200"/><wp:docPr id="7" name="Ảnh" descr="mô tả"/><a:graphic><a:graphicData uri="u"><pic:pic><pic:blipFill><a:blip r:embed="{rel}"><a:extLst/></a:blip>{rect}<a:stretch/></pic:blipFill><pic:spPr><a:xfrm{transform}><a:ext cx="914400" cy="457200"/></a:xfrm><a:ln w="9"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"#
    )
}

/// A picture in front of the text, 36000 EMU from two things.
fn floating(attrs: &str, x: &str, y: &str) -> String {
    let place = format!(
        r#"<wp:anchor distL="5" {attrs}><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="{x}"><wp:posOffset>36000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="{y}"><wp:align>bottom</wp:align></wp:positionV>"#
    );
    drawing("r1", "", "")
        .replace("<wp:inline>", &place)
        .replace("</wp:inline>", "</wp:anchor>")
        .replace("<wp:docPr", "<wp:wrapNone/><wp:docPr")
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
    let wrapped =
        floating(r#"behindDoc="0""#, "column", "paragraph").replace("wrapNone", "wrapSquare");
    let odd_place = floating(r#"distR="5""#, "somewhere", "paragraph");
    let hidden = floating(r#"distR="5""#, "column", "line").replace("docPr", r#"docPr hidden="1""#);
    let all = [
        drawing("r2", "", ""),
        drawing("r3", "", ""),
        drawing("r9", "", ""),
        drawing("r1", "", r#" rot="5400000""#),
        drawing("r1", r#"<a:srcRect l="60000" r="40000"/>"#, ""),
        wrapped,
        odd_place,
        hidden,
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

fn at(from: Reference, offset: i32) -> Position {
    Position {
        from,
        offset,
        align: None,
    }
}

fn in_front() -> Float {
    Float {
        behind: false,
        order: 9,
        x: at(Reference::Column, -36_000),
        y: at(Reference::Paragraph, 72_000),
    }
}

#[test]
fn reads_pictures_in_front_of_and_behind_the_text() {
    let xml = floating(
        r#"behindDoc="1" relativeHeight="251658240""#,
        "page",
        "margin",
    );
    let base = file(&format!("<w:p>{xml}</w:p>"));
    let doc = read_docx_bytes(&base).unwrap();
    let place = Float {
        behind: true,
        order: 251_658_240,
        x: at(Reference::Page, 36_000),
        y: Position {
            from: Reference::Margin,
            offset: 0,
            align: Some(FloatAlign::Bottom),
        },
    };
    assert_eq!(images(&doc)[0].float, Some(place));
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert!(part(&saved, "word/document.xml").contains(&xml));
}

#[test]
fn moves_a_picture_on_the_page() {
    let xml = floating(r#"locked="1""#, "page", "margin")
        .replace("</a:graphic>", "</a:graphic><wp14:sizeRelH/>");
    let base = file(&format!("<w:p>{xml}</w:p>"));
    let mut doc = read_docx_bytes(&base).unwrap();
    image_mut(&mut doc).float = Some(in_front());
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    // The schema has a fixed order.
    assert!(xml.contains(
        r#"<wp:anchor distL="5" locked="1" behindDoc="0" relativeHeight="9"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>-36000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>72000</wp:posOffset></wp:positionV><wp:extent cx="914400" cy="457200"/><wp:wrapNone/><wp:docPr"#
    ));
    assert!(xml.contains(r#"descr="mô tả""#) && !xml.contains("sizeRel"));
    let again = read_docx_bytes(&saved).unwrap();
    assert_eq!(images(&again)[0].float, Some(in_front()));
}

#[test]
fn takes_a_picture_out_of_the_text_and_back() {
    let base = file(&format!("<w:p>{}</w:p>", drawing("r1", "", "")));
    let mut doc = read_docx_bytes(&base).unwrap();
    image_mut(&mut doc).float = Some(in_front());
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let mut again = read_docx_bytes(&saved).unwrap();
    assert_eq!(images(&again)[0].float, Some(in_front()));

    image_mut(&mut again).float = None;
    let saved = write_docx_bytes(&again, &saved).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert!(xml.contains("<wp:inline distL=\"114300\"") || xml.contains("<wp:inline distT=\"0\""));
    for name in [
        "anchor",
        "position",
        "wrapNone",
        "behindDoc",
        "simplePos",
        "allowOverlap",
    ] {
        assert!(!xml.contains(name), "{name}");
    }
    assert_eq!(images(&read_docx_bytes(&saved).unwrap())[0].float, None);
}

#[test]
fn adds_a_new_picture_in_front_of_the_text() {
    let base = blank_docx();
    let id = new_image_path(&base, &Images::new(), ImageFormat::Gif).unwrap();
    let added = Images::from([(id.clone(), GIF.as_bytes().to_vec())]);
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![Block::Paragraph(Paragraph {
        content: vec![Inline::Image(Image {
            id,
            width: 9525,
            height: 9525,
            float: Some(in_front()),
            ..Image::default()
        })],
        ..Paragraph::default()
    })];
    let saved = write_docx_with_images(&doc, &base, &added).unwrap();
    let again = read_docx_bytes(&saved).unwrap();
    assert_eq!(images(&again)[0].float, Some(in_front()));
    let xml = part(&saved, "word/document.xml");
    assert!(xml.contains(r#"b="0"/><wp:wrapNone/><wp:docPr"#));
}
