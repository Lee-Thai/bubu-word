//! The package used for new documents, and the built-in styles.

use std::io::{Cursor, Write};

use zip::write::SimpleFileOptions;
use zip::ZipWriter;

pub const W_NS: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

const CONTENT_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>"#;

const ROOT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#;

const DOCUMENT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>"#;

/// Asks Word for its current layout rules. Without it, new files open in compatibility mode.
const SETTINGS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>"#;

/// Styles the ribbon offers: (default id, name, properties).
pub const BUILTIN_STYLES: &[(&str, &str, &str)] = &[
    (
        "Heading1",
        "heading 1",
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>"#,
    ),
    (
        "Heading2",
        "heading 2",
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="1D4ED8"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>"#,
    ),
    (
        "Heading3",
        "heading 3",
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="140" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="1D4ED8"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>"#,
    ),
    (
        "Heading4",
        "heading 4",
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="120" w:after="60"/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:bCs/><w:i/><w:iCs/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>"#,
    ),
    (
        "Heading5",
        "heading 5",
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="120" w:after="40"/><w:outlineLvl w:val="4"/></w:pPr><w:rPr><w:color w:val="1D4ED8"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>"#,
    ),
    (
        "Heading6",
        "heading 6",
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="120" w:after="40"/><w:outlineLvl w:val="5"/></w:pPr><w:rPr><w:i/><w:iCs/><w:color w:val="1D4ED8"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>"#,
    ),
    (
        "Quote",
        "Quote",
        r#"<w:pPr><w:ind w:left="720" w:right="720"/></w:pPr><w:rPr><w:i/><w:iCs/></w:rPr>"#,
    ),
    (
        "TOCHeading",
        TOC_HEADING,
        r#"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>"#,
    ),
    (
        "TOC1",
        "toc 1",
        r#"<w:pPr><w:spacing w:after="100"/></w:pPr>"#,
    ),
    (
        "TOC2",
        "toc 2",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="240"/></w:pPr>"#,
    ),
    (
        "TOC3",
        "toc 3",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="480"/></w:pPr>"#,
    ),
    (
        "TOC4",
        "toc 4",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="720"/></w:pPr>"#,
    ),
    (
        "TOC5",
        "toc 5",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="960"/></w:pPr>"#,
    ),
    (
        "TOC6",
        "toc 6",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="1200"/></w:pPr>"#,
    ),
    (
        "TOC7",
        "toc 7",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="1440"/></w:pPr>"#,
    ),
    (
        "TOC8",
        "toc 8",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="1680"/></w:pPr>"#,
    ),
    (
        "TOC9",
        "toc 9",
        r#"<w:pPr><w:spacing w:after="100"/><w:ind w:left="1920"/></w:pPr>"#,
    ),
];

/// Name of the style for the title of a table of contents, as in Word.
pub const TOC_HEADING: &str = "TOC Heading";

/// Styles that are not worth a place in the style gallery of Word.
fn is_hidden(name: &str) -> bool {
    name.starts_with("toc ")
}

/// Name of the character style links get, as in Word.
pub const HYPERLINK: &str = "Hyperlink";

pub fn hyperlink_xml(id: &str) -> String {
    format!(
        r#"<w:style w:type="character" w:styleId="{id}"><w:name w:val="{HYPERLINK}"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>"#
    )
}

/// Name of the style new tables get, as in Word.
pub const TABLE_GRID: &str = "Table Grid";

pub fn table_grid_xml(id: &str) -> String {
    let line = r#"w:val="single" w:sz="4" w:space="0" w:color="auto""#;
    format!(
        r#"<w:style w:type="table" w:styleId="{id}"><w:name w:val="{TABLE_GRID}"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top {line}/><w:left {line}/><w:bottom {line}/><w:right {line}/><w:insideH {line}/><w:insideV {line}/></w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>"#
    )
}

pub fn style_xml(id: &str, name: &str, props: &str, base: &str) -> String {
    let place = match is_hidden(name) {
        true => r#"<w:uiPriority w:val="39"/><w:unhideWhenUsed/>"#,
        false => "<w:qFormat/>",
    };
    format!(
        r#"<w:style w:type="paragraph" w:styleId="{id}"><w:name w:val="{name}"/><w:basedOn w:val="{base}"/><w:next w:val="{base}"/>{place}{props}</w:style>"#
    )
}

/// An empty A4 document with the built-in styles.
pub fn blank_docx() -> Vec<u8> {
    let builtin: String = BUILTIN_STYLES
        .iter()
        // The others are added once they are used.
        .filter(|(_, name, _)| !name.to_ascii_lowercase().starts_with("toc "))
        .map(|(id, name, props)| style_xml(id, name, props, "Normal"))
        .collect();
    let styles = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="{W_NS}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>{builtin}</w:styles>"#
    );
    let document = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="{W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>"#
    );

    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in [
        ("[Content_Types].xml", CONTENT_TYPES),
        ("_rels/.rels", ROOT_RELS),
        ("word/_rels/document.xml.rels", DOCUMENT_RELS),
        ("word/document.xml", &document),
        ("word/styles.xml", &styles),
        ("word/settings.xml", SETTINGS),
    ] {
        zip.start_file(name, SimpleFileOptions::default())
            .expect("writing to memory cannot fail");
        zip.write_all(content.as_bytes())
            .expect("writing to memory cannot fail");
    }
    zip.finish()
        .expect("writing to memory cannot fail")
        .into_inner()
}
