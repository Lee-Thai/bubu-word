//! Turns the file the user picked into the open document.

use std::path::PathBuf;

use bubu_doc::Lost;
use bubu_docx::Images;

use crate::error::CommandResult;
use crate::session::{display_name, OpenFile};

/// Also returns what a .doc file had and the document does not.
///
/// What a file is depends on its content, since many are named after the wrong format. One
/// that is not both a .docx file and named so gets no path. Saving then asks for a new one.
pub fn read(path: PathBuf, bytes: Vec<u8>) -> CommandResult<(OpenFile, Vec<&'static str>)> {
    let is_named_docx = path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("docx"));
    let (base, lost, is_old) = if bubu_doc::is_doc(&bytes) {
        let converted = bubu_doc::to_docx(&bytes)?;
        (converted.docx, converted.lost, true)
    } else {
        (bytes, vec![], !is_named_docx)
    };
    let lost = lost.into_iter().map(|part| match part {
        Lost::Comments => "comments",
        Lost::Shapes => "shapes",
        Lost::Objects => "objects",
    });
    let old_name = is_old.then(|| display_name(&path));
    let file = OpenFile {
        base,
        path: (!is_old).then_some(path),
        old_name,
        images: Images::new(),
    };
    Ok((file, lost.collect()))
}

#[cfg(test)]
#[path = "../../../crates/bubu-doc/tests/common/mod.rs"]
mod doc_files;

#[cfg(test)]
mod tests {
    use super::doc_files::Doc;
    use super::*;

    fn doc() -> Vec<u8> {
        Doc::new().paragraph("Hợp đồng").build()
    }

    #[test]
    fn a_docx_file_is_saved_where_it_came_from() {
        let path = PathBuf::from("/a/Hợp đồng.DOCX");
        let (file, lost) = read(path.clone(), bubu_docx::blank_docx()).unwrap();
        assert_eq!((file.path, file.old_name), (Some(path), None));
        assert!(lost.is_empty());
    }

    #[test]
    fn a_doc_file_is_converted_and_never_written_to() {
        // Also when it has the wrong name.
        for name in ["/a/Đơn từ.doc", "/a/Đơn từ.docx"] {
            let (file, _) = read(name.into(), doc()).unwrap();
            assert_eq!(file.path, None);
            assert_eq!(file.old_name.as_deref(), Some("Đơn từ"));
            let document = bubu_docx::read_docx_bytes(&file.base).unwrap();
            assert_eq!(document.plain_text().trim(), "Hợp đồng");
        }
    }

    #[test]
    fn a_docx_file_named_doc_opens_but_is_saved_elsewhere() {
        let blank = bubu_docx::blank_docx();
        let (file, _) = read("/a/Đơn.doc".into(), blank.clone()).unwrap();
        assert_eq!((file.path, file.base), (None, blank));
        assert_eq!(file.old_name.as_deref(), Some("Đơn"));
    }

    #[test]
    fn says_why_a_doc_file_cannot_be_read() {
        let code = |change: fn(&mut Doc)| {
            let mut doc = Doc::new();
            doc.paragraph("");
            change(&mut doc);
            let result = read("/a/b.doc".into(), doc.build());
            result.err().map(|e| e.code)
        };
        assert_eq!(code(|d| d.flags = 0x0100), Some("encrypted"));
        assert_eq!(code(|d| d.version = Some(0x68)), Some("tooOld"));
        assert_eq!(code(|d| d.signature = Some(0)), Some("invalidDocx"));
    }
}
