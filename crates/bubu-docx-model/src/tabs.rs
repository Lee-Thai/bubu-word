use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TabAlign {
    Left,
    Center,
    Right,
    /// Lines up the decimal separators of numbers.
    Decimal,
    /// A vertical line. Tabs do not stop at it.
    Bar,
    /// Takes away a stop of the style.
    Clear,
}

/// What fills the space of the tab.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TabLeader {
    Dot,
    Hyphen,
    Underscore,
    Heavy,
    MiddleDot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TabStop {
    /// Twips from the left margin, not from the indent of the paragraph.
    pub pos: i32,
    pub align: TabAlign,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub leader: Option<TabLeader>,
}

/// Adds the stops of `base` that `own` does not replace or clear, sorted by position.
pub(crate) fn inherit_tabs(own: &mut Option<Vec<TabStop>>, base: &Option<Vec<TabStop>>) {
    let Some(base) = base else { return };
    let tabs = own.get_or_insert_default();
    for stop in base {
        if !tabs.iter().any(|t| t.pos == stop.pos) {
            tabs.push(*stop);
        }
    }
    tabs.sort_by_key(|t| t.pos);
}
