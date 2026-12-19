//! Intermediate document model: paragraphs and runs with basic character formatting.
//!
//! This crate has no dependency on Tauri or on any file format.

use serde::{Deserialize, Serialize};

/// A whole document: an ordered list of blocks.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Document {
    pub blocks: Vec<Block>,
}

/// A top-level block. Tables and images arrive in later phases.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Block {
    Paragraph(Paragraph),
}

/// A paragraph made of consecutive runs of text.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Paragraph {
    pub runs: Vec<Run>,
}

/// A run of text sharing the same character formatting.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Run {
    pub text: String,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
}

impl Document {
    /// Number of paragraphs. Safe to print when debugging (no content).
    pub fn paragraph_count(&self) -> usize {
        self.blocks.len()
    }
}

impl Paragraph {
    /// Concatenated text of all runs.
    pub fn plain_text(&self) -> String {
        self.runs.iter().map(|r| r.text.as_str()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_text_joins_runs() {
        let p = Paragraph {
            runs: vec![
                Run { text: "Xin ".into(), ..Run::default() },
                Run { text: "chào".into(), bold: true, ..Run::default() },
            ],
        };
        assert_eq!(p.plain_text(), "Xin chào");
    }
}
