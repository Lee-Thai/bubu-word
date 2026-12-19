use std::io::{Cursor, Read};
use std::path::Path;

use bubu_docx_model::{Block, Document, Paragraph, Run};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;

use crate::DocxError;

/// Reads a .docx file from disk.
pub fn read_docx(path: &Path) -> Result<Document, DocxError> {
    let bytes = std::fs::read(path)?;
    read_docx_bytes(&bytes)
}

/// Reads a .docx file from memory.
pub fn read_docx_bytes(bytes: &[u8]) -> Result<Document, DocxError> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))?;
    let mut xml = String::new();
    archive
        .by_name("word/document.xml")?
        .read_to_string(&mut xml)?;
    parse_document_xml(&xml)
}

/// Returns the local name of a tag, dropping the `w:` namespace prefix.
fn local(name: &[u8]) -> &[u8] {
    match name.iter().rposition(|&b| b == b':') {
        Some(i) => &name[i + 1..],
        None => name,
    }
}

/// `<w:b/>` is on; `<w:b w:val="0"/>` or `"false"` or `"none"` is off.
fn toggle_on(e: &BytesStart) -> bool {
    for attr in e.attributes().flatten() {
        if local(attr.key.as_ref()) == b"val" {
            let v = attr.value;
            return !matches!(v.as_ref(), b"0" | b"false" | b"off" | b"none");
        }
    }
    true
}

/// Streaming parse state. Empty tags such as `<w:p/>` are handled as start then end.
#[derive(Default)]
struct State {
    doc: Document,
    paragraph: Option<Paragraph>,
    run: Option<Run>,
    in_text: bool,
    in_run_props: bool,
}

impl State {
    fn start(&mut self, e: &BytesStart) {
        match local(e.name().as_ref()) {
            b"p" => self.paragraph = Some(Paragraph::default()),
            b"r" if self.paragraph.is_some() => self.run = Some(Run::default()),
            b"rPr" if self.run.is_some() => self.in_run_props = true,
            b"b" if self.in_run_props => self.with_run(|r| r.bold = toggle_on(e)),
            b"i" if self.in_run_props => self.with_run(|r| r.italic = toggle_on(e)),
            b"u" if self.in_run_props => self.with_run(|r| r.underline = toggle_on(e)),
            b"t" if self.run.is_some() => self.in_text = true,
            b"tab" if !self.in_run_props => self.with_run(|r| r.text.push('\t')),
            b"br" => self.with_run(|r| r.text.push('\n')),
            _ => {}
        }
    }

    fn end(&mut self, name: &[u8]) {
        match local(name) {
            b"t" => self.in_text = false,
            b"rPr" => self.in_run_props = false,
            b"r" => {
                if let (Some(r), Some(p)) = (self.run.take(), self.paragraph.as_mut()) {
                    p.runs.push(r);
                }
            }
            b"p" => {
                if let Some(p) = self.paragraph.take() {
                    self.doc.blocks.push(Block::Paragraph(p));
                }
            }
            _ => {}
        }
    }

    fn with_run(&mut self, f: impl FnOnce(&mut Run)) {
        if let Some(r) = self.run.as_mut() {
            f(r);
        }
    }
}

fn parse_document_xml(xml: &str) -> Result<Document, DocxError> {
    let mut reader = Reader::from_str(xml);
    let mut state = State::default();
    loop {
        match reader
            .read_event()
            .map_err(|e| DocxError::Xml(e.to_string()))?
        {
            Event::Start(e) => state.start(&e),
            Event::Empty(e) => {
                state.start(&e);
                state.end(e.name().as_ref());
            }
            Event::End(e) => state.end(e.name().as_ref()),
            Event::Text(t) if state.in_text => {
                let text = t.unescape().map_err(|e| DocxError::Xml(e.to_string()))?;
                state.with_run(|r| r.text.push_str(&text));
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(state.doc)
}
