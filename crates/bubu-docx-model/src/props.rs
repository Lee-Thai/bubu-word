use serde::{Deserialize, Serialize};

use crate::tabs::{inherit_tabs, TabStop};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Align {
    Left,
    Center,
    Right,
    Justify,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LineRule {
    /// `value` is in 1/240 of a line.
    Auto,
    /// `value` is in twips.
    Exact,
    AtLeast,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineSpacing {
    pub value: u32,
    pub rule: LineRule,
}

/// Link to a numbering definition. `num_id` 0 means "no list", overriding the style.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListRef {
    pub num_id: u32,
    pub level: u32,
}

/// One line of a paragraph border.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParagraphBorder {
    /// OOXML border style, such as `single`. `nil` and `none` mean no border.
    pub style: String,
    /// Width in eighths of a point.
    pub size: u32,
    /// `RRGGBB`. Nothing for automatic.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Distance from the text in points.
    #[serde(default)]
    pub space: u32,
}

/// Lines around a paragraph. A horizontal line is an empty paragraph with a bottom one.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ParagraphBorders {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top: Option<ParagraphBorder>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub left: Option<ParagraphBorder>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bottom: Option<ParagraphBorder>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub right: Option<ParagraphBorder>,
    /// Between neighbors that have the same borders. Without it they share one box.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub between: Option<ParagraphBorder>,
    /// Raw XML of the rare `w:bar`.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ParagraphProps {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<Align>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub indent_left: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub indent_right: Option<i32>,
    /// First line indent. Negative values are a hanging indent.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub indent_first: Option<i32>,
    /// Added to those of the style, so a stop may be there only to clear one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tabs: Option<Vec<TabStop>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub space_before: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub space_after: Option<u32>,
    /// No spacing towards neighbors of the same style.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contextual_spacing: Option<bool>,
    /// Stays on the page of the paragraph that follows.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keep_next: Option<bool>,
    /// All lines stay on one page.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keep_lines: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page_break_before: Option<bool>,
    /// Never leaves a single line behind on a page. On unless switched off.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub widow_control: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<LineSpacing>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub list: Option<ListRef>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub borders: Option<Box<ParagraphBorders>>,
    /// Formatting of the paragraph mark. List numbers and empty lines use it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mark: Option<Box<RunProps>>,
    /// Name of a bookmark around the paragraph that has to be written. Those that are in
    /// the file already are part of the content.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bookmark: Option<String>,
    /// Raw `w:pPr` children the model does not understand.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VertAlign {
    Super,
    Sub,
}

/// Character formatting. `Some(false)` switches off what a style switched on.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RunProps {
    /// Character style id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bold: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub italic: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strike: Option<bool>,
    /// OOXML underline value, such as `single`, `double` or `none`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub underline: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vert_align: Option<VertAlign>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font: Option<String>,
    /// Font of Korean, Chinese and Japanese characters, which Word keeps apart from the
    /// others. Nothing if the styles decide.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font_asian: Option<String>,
    /// Font size in half-points.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u32>,
    /// Text color as `RRGGBB`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// OOXML highlight name, such as `yellow`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub highlight: Option<String>,
    /// Background color as `RRGGBB`. Highlights only come in a few fixed colors, and
    /// cover this one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shading: Option<String>,
    /// Raw `w:rPr` children the model does not understand.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StyleKind {
    Paragraph,
    Character,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Style {
    pub id: String,
    /// Style name as stored, for example `heading 1`. Ids differ between Word languages.
    pub name: String,
    pub kind: StyleKind,
    pub is_default: bool,
    pub paragraph: ParagraphProps,
    pub run: RunProps,
}

macro_rules! inherit {
    ($self:ident, $base:ident, $($field:ident),+) => {
        $(if $self.$field.is_none() { $self.$field = $base.$field.clone(); })+
    };
}

impl ParagraphProps {
    /// Fills unset values from `base`.
    pub fn inherit(&mut self, base: &ParagraphProps) {
        inherit!(
            self,
            base,
            align,
            indent_left,
            indent_right,
            indent_first,
            space_before,
            space_after,
            contextual_spacing,
            keep_next,
            keep_lines,
            page_break_before,
            widow_control,
            line,
            list,
            borders
        );
        inherit_tabs(&mut self.tabs, &base.tabs);
    }
}

impl RunProps {
    /// Fills unset values from `base`.
    pub fn inherit(&mut self, base: &RunProps) {
        inherit!(
            self, base, bold, italic, strike, underline, vert_align, font, font_asian, size, color,
            highlight, shading
        );
    }
}
