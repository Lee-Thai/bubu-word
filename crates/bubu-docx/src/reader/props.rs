//! Paragraph and character properties.

use bubu_docx_model::{
    Align, LineRule, LineSpacing, ListRef, ParagraphBorder, ParagraphBorders, ParagraphProps,
    RunProps, TabAlign, TabLeader, TabStop, VertAlign,
};

use super::shapes::color::Palette;
use crate::xml::Element;

/// Spacing Word uses for `beforeAutospacing` and `afterAutospacing`.
const AUTO_SPACING: u32 = 280;

/// Fonts, colors and lines that a document refers to by name.
#[derive(Default)]
pub struct Theme {
    major: Option<String>,
    minor: Option<String>,
    pub palette: Palette,
}

impl Theme {
    pub fn read(theme: Option<&Element>) -> Self {
        let scheme = theme
            .and_then(|t| t.child("a:themeElements"))
            .and_then(|e| e.child("a:fontScheme"));
        let latin = |name: &str| {
            scheme?
                .child(name)?
                .child("a:latin")?
                .attr("typeface")
                .filter(|f| !f.is_empty())
                .map(str::to_string)
        };
        Theme {
            major: latin("a:majorFont"),
            minor: latin("a:minorFont"),
            palette: Palette::read(theme),
        }
    }

    fn resolve(&self, name: &str) -> Option<String> {
        if name.starts_with("major") {
            self.major.clone()
        } else {
            self.minor.clone()
        }
    }
}

/// Reads an integer, tolerating the decimals some producers write.
pub fn int(value: Option<&str>) -> Option<i32> {
    let value = value?;
    value
        .parse()
        .ok()
        .or_else(|| value.parse::<f64>().ok().map(|f| f.round() as i32))
}

pub fn positive(value: Option<&str>) -> Option<u32> {
    int(value).and_then(|v| u32::try_from(v).ok())
}

/// A color as `RRGGBB`. Nothing for `auto`.
pub fn hex_color(value: Option<&str>) -> Option<String> {
    value
        .filter(|v| v.len() == 6 && v.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(str::to_ascii_uppercase)
}

/// OOXML on/off value: a missing `w:val` means on.
pub fn is_on(value: Option<&str>) -> bool {
    !matches!(value, Some("0" | "false" | "off" | "none"))
}

pub fn read_paragraph_props(ppr: Option<&Element>, theme: &Theme) -> ParagraphProps {
    let mut props = ParagraphProps::default();
    for e in ppr.into_iter().flat_map(Element::elements) {
        match e.name.as_str() {
            "w:pStyle" => props.style = e.val().map(str::to_string),
            "w:jc" => match e.val() {
                Some("left" | "start") => props.align = Some(Align::Left),
                Some("center") => props.align = Some(Align::Center),
                Some("right" | "end") => props.align = Some(Align::Right),
                Some("both") => props.align = Some(Align::Justify),
                _ => props.extra.push(e.to_xml()),
            },
            "w:ind" => {
                props.indent_left = int(e.attr("w:left").or(e.attr("w:start")));
                props.indent_right = int(e.attr("w:right").or(e.attr("w:end")));
                props.indent_first = int(e.attr("w:hanging"))
                    .map(|h| -h)
                    .or(int(e.attr("w:firstLine")));
            }
            "w:tabs" => {
                props.tabs = read_tabs(e);
                if props.tabs.is_none() {
                    props.extra.push(e.to_xml());
                }
            }
            "w:spacing" => read_spacing(e, &mut props),
            "w:contextualSpacing" => props.contextual_spacing = Some(is_on(e.val())),
            "w:keepNext" => props.keep_next = Some(is_on(e.val())),
            "w:keepLines" => props.keep_lines = Some(is_on(e.val())),
            "w:pageBreakBefore" => props.page_break_before = Some(is_on(e.val())),
            "w:widowControl" => props.widow_control = Some(is_on(e.val())),
            "w:numPr" => {
                props.list = positive(e.child_val("w:numId")).map(|num_id| ListRef {
                    num_id,
                    level: positive(e.child_val("w:ilvl")).unwrap_or(0).min(8),
                });
                if props.list.is_none() {
                    props.extra.push(e.to_xml());
                }
            }
            "w:pBdr" => props.borders = Some(Box::new(read_borders(e))),
            "w:rPr" => props.mark = Some(Box::new(read_run_props(Some(e), theme))),
            // Returned separately by the body reader.
            "w:sectPr" => {}
            _ => props.extra.push(e.to_xml()),
        }
    }
    props
}

/// Nothing if there is a stop the model does not know.
fn read_tabs(e: &Element) -> Option<Vec<TabStop>> {
    let mut tabs = e
        .elements()
        .map(|e| {
            let align = match e.val()? {
                "left" | "start" => TabAlign::Left,
                "center" => TabAlign::Center,
                "right" | "end" => TabAlign::Right,
                "decimal" => TabAlign::Decimal,
                "bar" => TabAlign::Bar,
                "clear" => TabAlign::Clear,
                _ => return None,
            };
            let leader = match e.attr("w:leader") {
                None | Some("none") => None,
                Some("dot") => Some(TabLeader::Dot),
                Some("hyphen") => Some(TabLeader::Hyphen),
                Some("underscore") => Some(TabLeader::Underscore),
                Some("heavy") => Some(TabLeader::Heavy),
                Some("middleDot") => Some(TabLeader::MiddleDot),
                Some(_) => return None,
            };
            let pos = int(e.attr("w:pos"))?;
            Some(TabStop { pos, align, leader })
        })
        .collect::<Option<Vec<_>>>()?;
    tabs.sort_by_key(|t| t.pos);
    Some(tabs)
}

/// Word uses half an inch when the file does not say.
pub fn default_tab(settings: Option<&Element>) -> u32 {
    settings
        .and_then(|s| positive(s.child_val("w:defaultTabStop")))
        .filter(|v| *v > 0)
        .unwrap_or(720)
}

fn read_borders(e: &Element) -> ParagraphBorders {
    let mut borders = ParagraphBorders::default();
    for e in e.elements() {
        let side = match e.name.as_str() {
            "w:top" => &mut borders.top,
            "w:left" | "w:start" => &mut borders.left,
            "w:bottom" => &mut borders.bottom,
            "w:right" | "w:end" => &mut borders.right,
            "w:between" => &mut borders.between,
            _ => {
                borders.extra.push(e.to_xml());
                continue;
            }
        };
        *side = Some(ParagraphBorder {
            style: e.val().unwrap_or("nil").to_string(),
            size: positive(e.attr("w:sz")).unwrap_or(0),
            color: hex_color(e.attr("w:color")),
            space: positive(e.attr("w:space")).unwrap_or(0),
        });
    }
    borders
}

/// Files that started in an old version of Word can ask for its way to space paragraphs.
pub fn spacing_added(settings: Option<&Element>) -> bool {
    settings
        .and_then(|s| s.child("w:compat"))
        .and_then(|c| c.child("w:doNotUseHTMLParagraphAutoSpacing"))
        .is_some_and(|e| is_on(e.val()))
}

fn read_spacing(e: &Element, props: &mut ParagraphProps) {
    let auto = |name: &str| {
        e.attr(name)
            .filter(|v| is_on(Some(v)))
            .map(|_| AUTO_SPACING)
    };
    props.space_before = auto("w:beforeAutospacing").or(positive(e.attr("w:before")));
    props.space_after = auto("w:afterAutospacing").or(positive(e.attr("w:after")));
    props.line = positive(e.attr("w:line"))
        .filter(|v| *v > 0)
        .map(|value| LineSpacing {
            value,
            rule: match e.attr("w:lineRule") {
                Some("exact") => LineRule::Exact,
                Some("atLeast") => LineRule::AtLeast,
                _ => LineRule::Auto,
            },
        });
}

pub fn read_run_props(rpr: Option<&Element>, theme: &Theme) -> RunProps {
    let mut props = RunProps::default();
    let Some(rpr) = rpr else { return props };
    for e in rpr.elements() {
        let known = match e.name.as_str() {
            "w:rStyle" => set(&mut props.style, e.val().map(str::to_string)),
            "w:b" => set(&mut props.bold, Some(is_on(e.val()))),
            "w:i" => set(&mut props.italic, Some(is_on(e.val()))),
            "w:strike" => set(&mut props.strike, Some(is_on(e.val()))),
            "w:u" => set(&mut props.underline, e.val().map(str::to_string)),
            "w:vertAlign" => {
                let value = match e.val() {
                    Some("superscript") => Some(VertAlign::Super),
                    Some("subscript") => Some(VertAlign::Sub),
                    _ => None,
                };
                set(&mut props.vert_align, value)
            }
            "w:rFonts" => {
                let font = e
                    .attr("w:asciiTheme")
                    .and_then(|t| theme.resolve(t))
                    .or_else(|| e.attr("w:ascii").map(str::to_string));
                set(&mut props.font, font)
            }
            "w:sz" => set(&mut props.size, positive(e.val()).filter(|v| *v > 0)),
            "w:color" => set(&mut props.color, hex_color(e.val())),
            "w:highlight" => {
                let name = e.val().filter(|v| *v != "none").map(str::to_string);
                set(&mut props.highlight, name)
            }
            // Patterns, such as `pct25`, mix two colors and stay as they are.
            "w:shd" if e.val() == Some("clear") => {
                set(&mut props.shading, hex_color(e.attr("w:fill")))
            }
            // Complex script twins are written again from the main value.
            "w:bCs" => rpr.child("w:b").is_some(),
            "w:iCs" => rpr.child("w:i").is_some(),
            "w:szCs" => rpr.child("w:sz").is_some(),
            _ => false,
        };
        if !known {
            props.extra.push(e.to_xml());
        }
    }
    props
}

/// Stores a value and reports whether there was one.
fn set<T>(slot: &mut Option<T>, value: Option<T>) -> bool {
    *slot = value;
    slot.is_some()
}
