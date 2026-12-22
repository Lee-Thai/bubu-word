//! `bubu-cli roundtrip <file.docx>`: reads a file, writes it in memory, reads it again and
//! compares both. The file on disk is never changed and its content is never printed.

use std::collections::BTreeMap;
use std::process::ExitCode;

use bubu_docx::{read_docx_bytes, write_docx_bytes, DocxError};
use bubu_docx_model::{Block, Document, Inline};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [command, path] = args.as_slice() else {
        eprintln!("usage: bubu-cli roundtrip <file.docx>");
        return ExitCode::from(2);
    };
    if command != "roundtrip" {
        eprintln!("unknown command");
        return ExitCode::from(2);
    }
    match roundtrip(path) {
        Ok(true) => {
            println!("roundtrip: OK");
            ExitCode::SUCCESS
        }
        Ok(false) => {
            println!("roundtrip: DIFFERENT");
            ExitCode::FAILURE
        }
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::FAILURE
        }
    }
}

fn roundtrip(path: &str) -> Result<bool, DocxError> {
    let bytes = std::fs::read(path)?;
    let before = read_docx_bytes(&bytes)?;
    let after = read_docx_bytes(&write_docx_bytes(&before, &bytes)?)?;
    let (old, new) = (counts(&before), counts(&after));
    for (name, n) in &old {
        println!("{name}: {n} -> {}", new.get(name).unwrap_or(&0));
    }
    Ok(before == after)
}

fn counts(doc: &Document) -> BTreeMap<String, usize> {
    let mut out = BTreeMap::new();
    let mut add = |name| *out.entry(name).or_insert(0) += 1;
    count_blocks(&doc.blocks, &mut add);
    for header in &doc.headers {
        add(format!("{:?} {:?}", header.region, header.pages));
        count_blocks(&header.blocks, &mut |name| {
            add(format!("{name} in headers"))
        });
    }
    out
}

fn count_blocks(blocks: &[Block], add: &mut dyn FnMut(String)) {
    for block in blocks {
        match block {
            Block::Paragraph(p) => {
                add("paragraphs".into());
                for inline in &p.content {
                    match inline {
                        Inline::Text(_) => add("runs".into()),
                        Inline::Image(_) => add("images".into()),
                        Inline::Field(_) => add("page numbers".into()),
                        Inline::Opaque(o) => add(format!("kept inline {:?}", o.kind)),
                    }
                }
            }
            Block::Table(t) => {
                add("tables".into());
                for row in &t.rows {
                    add("table rows".into());
                    for cell in &row.cells {
                        add("table cells".into());
                        count_blocks(&cell.blocks, add);
                    }
                }
            }
            Block::Toc(toc) => {
                add("tables of contents".into());
                toc.entries.iter().for_each(|_| add("entries".into()));
            }
            Block::Opaque(o) => add(format!("kept block {:?}", o.kind)),
        }
    }
}
