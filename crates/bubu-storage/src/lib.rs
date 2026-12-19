//! Safe file writes and crash recovery files.

mod atomic;
mod recovery;

pub use atomic::write_atomic;
pub use recovery::{Meta, Orphan, Recovery};
