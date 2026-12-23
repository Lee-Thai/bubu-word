mod common;

use bubu_docx::{blank_docx, read_docx_bytes, DocxError};
use bubu_docx_model::{
    Align, Block, Inline, LineRule, ListRef, NumberSuffix, OpaqueKind, VertAlign,
};
use common::{body, build, paragraphs, runs, zip_files, Parts};

#[test]
fn reads_vietnamese_text_tabs_breaks_and_empty_paragraphs() {
    let doc = read_docx_bytes(&body(
        r#"<w:p/><w:p><w:r><w:t xml:space="preserve">Độc lập </w:t><w:tab/><w:t>Tự do</w:t><w:br/><w:t>Hạnh phúc</w:t></w:r></w:p>"#,
    ))
    .unwrap();
    let ps = paragraphs(&doc);
    assert_eq!(ps.len(), 2);
    assert!(ps[0].content.is_empty());
    assert_eq!(ps[1].plain_text(), "Độc lập \tTự do\nHạnh phúc");
}

#[test]
fn reads_character_formatting() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:r><w:rPr><w:rFonts w:ascii="Arial"/><w:b/><w:i w:val="0"/><w:strike/><w:color w:val="ff0000"/><w:sz w:val="26"/><w:highlight w:val="yellow"/><w:u w:val="single"/><w:vertAlign w:val="superscript"/><w:caps/></w:rPr><w:t>x</w:t></w:r></w:p>"#,
    ))
    .unwrap();
    let p = paragraphs(&doc)[0];
    let props = &runs(p)[0].props;
    assert_eq!(props.font.as_deref(), Some("Arial"));
    assert_eq!(
        (props.bold, props.italic, props.strike),
        (Some(true), Some(false), Some(true))
    );
    assert_eq!(props.color.as_deref(), Some("FF0000"));
    assert_eq!(props.size, Some(26));
    assert_eq!(props.highlight.as_deref(), Some("yellow"));
    assert_eq!(props.underline.as_deref(), Some("single"));
    assert_eq!(props.vert_align, Some(VertAlign::Super));
    assert_eq!(props.extra, ["<w:caps/>"]);
}

#[test]
fn reads_plain_shading_and_keeps_patterns() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:r><w:rPr><w:shd w:val="clear" w:color="auto" w:fill="ffe599" w:themeFill="accent4"/></w:rPr><w:t>a</w:t></w:r><w:r><w:rPr><w:shd w:val="pct25" w:color="auto" w:fill="FFE599"/></w:rPr><w:t>b</w:t></w:r><w:r><w:rPr><w:shd w:val="clear" w:color="auto" w:fill="auto"/></w:rPr><w:t>c</w:t></w:r></w:p>"#,
    ))
    .unwrap();
    let runs = runs(paragraphs(&doc)[0]);
    assert_eq!(runs[0].props.shading.as_deref(), Some("FFE599"));
    assert!(runs[0].props.extra.is_empty());
    for run in &runs[1..] {
        assert_eq!(run.props.shading, None);
        assert_eq!(run.props.extra.len(), 1);
    }
}

#[test]
fn merges_runs_with_equal_formatting() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:r><w:t>Hợp </w:t></w:r><w:proofErr w:type="spellStart"/><w:r w:rsidR="1"><w:t>đồng</w:t></w:r></w:p>"#,
    ))
    .unwrap();
    assert_eq!(runs(paragraphs(&doc)[0]).len(), 1);
}

#[test]
fn reads_paragraph_formatting() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:pPr><w:keepNext/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr><w:kinsoku/><w:spacing w:before="120" w:after="60" w:line="360" w:lineRule="auto"/><w:ind w:left="720" w:hanging="360"/><w:jc w:val="both"/></w:pPr></w:p>"#,
    ))
    .unwrap();
    let props = &paragraphs(&doc)[0].props;
    assert_eq!(props.align, Some(Align::Justify));
    assert_eq!(
        (props.indent_left, props.indent_first),
        (Some(720), Some(-360))
    );
    assert_eq!(
        (props.space_before, props.space_after),
        (Some(120), Some(60))
    );
    let line = props.line.unwrap();
    assert_eq!((line.value, line.rule), (360, LineRule::Auto));
    assert_eq!(
        props.list,
        Some(ListRef {
            num_id: 3,
            level: 1
        })
    );
    assert_eq!(props.extra, ["<w:kinsoku/>"]);
    assert_eq!(props.keep_next, Some(true));
}

#[test]
fn resolves_style_inheritance_and_theme_fonts() {
    let doc = read_docx_bytes(&build(Parts {
        body: "<w:p/>",
        styles: Some(
            r#"<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
            <w:style w:type="paragraph" w:default="1" w:styleId="Binhthng"><w:name w:val="Normal"/></w:style>
            <w:style w:type="paragraph" w:styleId="u1"><w:name w:val="heading 1"/><w:basedOn w:val="Binhthng"/><w:rPr><w:b/></w:rPr></w:style>
            <w:style w:type="paragraph" w:styleId="loop"><w:name w:val="loop"/><w:basedOn w:val="loop"/></w:style>"#,
        ),
        theme: Some(r#"<a:theme xmlns:a="x"><a:themeElements><a:fontScheme><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>"#),
        ..Parts::default()
    }))
    .unwrap();
    let heading = doc.styles.iter().find(|s| s.name == "heading 1").unwrap();
    assert_eq!(heading.id, "u1");
    assert_eq!(heading.run.font.as_deref(), Some("Calibri"));
    assert_eq!((heading.run.size, heading.run.bold), (Some(22), Some(true)));
    assert!(
        doc.styles.iter().any(|s| s.name == "Quote"),
        "missing built-in is offered"
    );
}

#[test]
fn reads_numbering_with_overrides() {
    let doc = read_docx_bytes(&build(Parts {
        body: "<w:p/>",
        numbering: Some(
            r#"<w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Điều %1."/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
            <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num>
            <w:num w:numId="2"><w:abstractNumId w:val="7"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num>"#,
        ),
        ..Parts::default()
    }))
    .unwrap();
    assert_eq!(doc.numbering.len(), 2);
    assert_eq!(doc.numbering[0].levels[0].text, "Điều %1.");
    assert!(!doc.numbering[0].restart);
    assert!(doc.numbering[1].restart);
    assert_eq!(doc.numbering[1].levels[0].start, 5);
}

#[test]
fn reads_how_numbers_look() {
    let doc = read_docx_bytes(&build(Parts {
        body: "<w:p/>",
        numbering: Some(
            r#"<w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:suff w:val="space"/><w:lvlText w:val="%1."/><w:lvlJc w:val="right"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="900"/></w:tabs></w:pPr><w:rPr><w:rFonts w:ascii="Times New Roman"/><w:b/><w:i w:val="0"/><w:sz w:val="28"/></w:rPr></w:lvl>
            <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/><w:lvlText w:val="&#xF0B7;"/><w:rPr><w:rFonts w:ascii="Symbol"/><w:sz w:val="20"/></w:rPr></w:lvl></w:abstractNum>
            <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num>"#,
        ),
        ..Parts::default()
    }))
    .unwrap();
    let [number, bullet] = &doc.numbering[0].levels[..] else {
        panic!("two levels")
    };
    assert_eq!(number.suffix, NumberSuffix::Space);
    assert_eq!(number.align, Some(Align::Right));
    assert_eq!(number.tabs[0].pos, 900);
    assert_eq!(number.run.font.as_deref(), Some("Times New Roman"));
    assert_eq!(
        (number.run.bold, number.run.italic),
        (Some(true), Some(false))
    );
    assert_eq!(number.run.size, Some(28));
    assert_eq!(bullet.suffix, NumberSuffix::Tab);
    assert_eq!(bullet.run.font, None, "it has no normal bullet");
    assert_eq!((bullet.text.as_str(), bullet.run.size), ("•", Some(20)));
}

#[test]
fn keeps_unsupported_content_as_opaque() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:pPr><w:sectPr><w:pgSz w:w="1" w:h="2"/></w:sectPr></w:pPr><w:r><w:t>a</w:t><w:drawing><x/></w:drawing><w:t>b</w:t></w:r><w:hyperlink r:id="rId9"><w:r><w:t>liên kết</w:t></w:r></w:hyperlink></w:p>
        <w:tbl><w:tr><w:trPr><w:gridBefore w:val="1"/></w:trPr><w:tc><w:p><w:r><w:t>STT</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Giá trị</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"#,
    ))
    .unwrap();
    let kinds: Vec<_> = paragraphs(&doc)[0]
        .content
        .iter()
        .map(|i| match i {
            Inline::Text(_) => None,
            Inline::Image(_) | Inline::Field(_) => panic!("not a picture"),
            Inline::Opaque(o) => Some(o.kind),
        })
        .collect();
    assert_eq!(
        kinds,
        [None, Some(OpaqueKind::Image), None, Some(OpaqueKind::Link)]
    );
    assert!(matches!(&doc.blocks[1], Block::Opaque(o) if o.kind == OpaqueKind::Section));
    let Block::Opaque(table) = &doc.blocks[2] else {
        panic!("expected a table")
    };
    assert_eq!(table.preview, [["STT", "Giá trị"]]);
}

#[test]
fn blank_document_is_readable() {
    let doc = read_docx_bytes(&blank_docx()).unwrap();
    assert_eq!(doc.blocks.len(), 1);
    assert_eq!(doc.styles.len(), 19);
    assert_eq!(doc.page.width, 11906);
}

#[test]
fn rejects_invalid_files() {
    assert!(matches!(
        read_docx_bytes(b"not a zip"),
        Err(DocxError::Zip(_))
    ));
    let empty = zip_files(&[("other.txt".into(), "x".into())]);
    assert!(matches!(
        read_docx_bytes(&empty),
        Err(DocxError::MissingDocumentPart)
    ));
}
