use crate::{Block, Document, Inline, OpaqueKind, Paragraph, PAGE_BREAK};

impl Document {
    /// Plain text for .txt export: one line per paragraph, tables as tab-separated rows.
    pub fn plain_text(&self) -> String {
        blocks_text(&self.blocks)
    }
}

fn blocks_text(blocks: &[Block]) -> String {
    let mut out = String::new();
    let mut push_row = |cells: Vec<String>| {
        out.push_str(&cells.join("\t"));
        out.push('\n');
    };
    for block in blocks {
        match block {
            Block::Paragraph(p) => push_row(vec![p.plain_text()]),
            Block::Toc(toc) => {
                for entry in &toc.entries {
                    push_row(vec![entry.plain_text()]);
                }
            }
            Block::Table(t) => {
                for row in &t.rows {
                    let cells = row.cells.iter();
                    push_row(cells.map(|c| one_line(&blocks_text(&c.blocks))).collect());
                }
            }
            Block::Opaque(o) if matches!(o.kind, OpaqueKind::Section | OpaqueKind::Marker) => {}
            Block::Opaque(o) => {
                for row in &o.preview {
                    push_row(row.iter().map(|c| one_line(c)).collect());
                }
            }
        }
    }
    out
}

fn one_line(text: &str) -> String {
    text.trim_end().replace('\n', " ")
}

impl Paragraph {
    pub fn plain_text(&self) -> String {
        let text: String = self
            .content
            .iter()
            .map(|inline| match inline {
                Inline::Text(run) => run.text.as_str(),
                Inline::Image(_) => "",
                Inline::Field(field) => field.text.as_str(),
                Inline::Opaque(o) => o.text.as_str(),
            })
            .collect();
        text.trim_end_matches(PAGE_BREAK).replace(PAGE_BREAK, "\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{OpaqueBlock, Run};

    #[test]
    fn exports_paragraphs_and_tables() {
        let text = |s: &str| {
            Inline::Text(Run {
                text: s.into(),
                ..Run::default()
            })
        };
        let doc = Document {
            blocks: vec![
                Block::Paragraph(Paragraph {
                    content: vec![text("Xin "), text("chào")],
                    ..Paragraph::default()
                }),
                Block::Opaque(OpaqueBlock {
                    section: None,
                    kind: OpaqueKind::Table,
                    xml: String::new(),
                    preview: vec![vec!["1".into(), "Thiết kế\nweb".into()]],
                }),
            ],
            ..Document::default()
        };
        let breaks = Paragraph {
            content: vec![text("a\u{c}b\u{c}")],
            ..Paragraph::default()
        };
        assert_eq!(breaks.plain_text(), "a\nb");
        assert_eq!(doc.plain_text(), "Xin chào\n1\tThiết kế web\n");
    }
}
