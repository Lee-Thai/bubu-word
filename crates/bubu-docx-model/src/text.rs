use crate::{Block, Document, Inline, OpaqueKind, Paragraph};

impl Document {
    /// Plain text for .txt export: one line per paragraph, tables as tab-separated rows.
    pub fn plain_text(&self) -> String {
        let mut out = String::new();
        for block in &self.blocks {
            match block {
                Block::Paragraph(p) => {
                    out.push_str(&p.plain_text());
                    out.push('\n');
                }
                Block::Opaque(o) if matches!(o.kind, OpaqueKind::Section | OpaqueKind::Marker) => {}
                Block::Opaque(o) => {
                    for row in &o.preview {
                        let cells: Vec<String> = row.iter().map(|c| c.replace('\n', " ")).collect();
                        out.push_str(&cells.join("\t"));
                        out.push('\n');
                    }
                }
            }
        }
        out
    }
}

impl Paragraph {
    pub fn plain_text(&self) -> String {
        self.content
            .iter()
            .map(|inline| match inline {
                Inline::Text(run) => run.text.as_str(),
                Inline::Opaque(o) => o.text.as_str(),
            })
            .collect()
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
                    kind: OpaqueKind::Table,
                    xml: String::new(),
                    preview: vec![vec!["1".into(), "Thiết kế\nweb".into()]],
                }),
            ],
            ..Document::default()
        };
        assert_eq!(doc.plain_text(), "Xin chào\n1\tThiết kế web\n");
    }
}
