//! Decides where the pages of a document end.
//!
//! The webview lays out text, so it measures the height of every line. This crate knows the
//! rules of Word and says which line starts a new page. It never sees the text itself.
//!
//! Lengths can be in any unit, as long as it is always the same one.

mod flow;
mod pages;
mod pieces;
mod rows;

pub use flow::{Block, Cell, Flow, Paragraph, Row, Table};
pub use pages::{paginate, Cut, Page, Start};
