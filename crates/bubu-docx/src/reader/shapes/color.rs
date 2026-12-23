//! Colors of drawings, which often come from the theme.

use std::collections::HashMap;

use crate::xml::Element;

use super::super::props::hex_color;

/// Colors and line widths that shapes refer to.
#[derive(Default)]
pub struct Palette {
    colors: HashMap<String, String>,
    lines: Vec<u32>,
}

impl Palette {
    pub fn read(theme: Option<&Element>) -> Self {
        let elements = theme.and_then(|t| t.child("a:themeElements"));
        let scheme = elements.and_then(|e| e.child("a:clrScheme"));
        let colors = scheme.into_iter().flat_map(Element::elements);
        let lines = elements
            .and_then(|e| e.child("a:fmtScheme"))
            .and_then(|f| f.child("a:lnStyleLst"));
        let empty = Palette::default();
        Palette {
            colors: colors
                .filter_map(|e| {
                    let name = e.name.strip_prefix("a:")?;
                    Some((name.to_string(), empty.color(e)?))
                })
                .collect(),
            lines: lines
                .into_iter()
                .flat_map(Element::elements)
                .filter_map(|line| line.attr("w")?.parse().ok())
                .collect(),
        }
    }

    /// Width of a line that names one of the theme, counted from 1.
    pub fn line(&self, index: usize) -> u32 {
        let width = index.checked_sub(1).and_then(|i| self.lines.get(i));
        width.copied().unwrap_or(9525)
    }

    /// The color inside an element such as `a:solidFill`.
    pub fn color(&self, parent: &Element) -> Option<String> {
        parent.elements().find_map(|e| {
            let value = e.attr("val");
            let base = match e.name.as_str() {
                "a:srgbClr" => hex_color(value)?,
                "a:sysClr" => hex_color(e.attr("lastClr"))?,
                "a:prstClr" => named(value?)?.to_string(),
                "a:schemeClr" => {
                    let name = match value? {
                        "tx1" => "dk1",
                        "bg1" => "lt1",
                        "tx2" => "dk2",
                        "bg2" => "lt2",
                        name => name,
                    };
                    self.colors.get(name)?.clone()
                }
                _ => return None,
            };
            Some(changed(&base, e))
        })
    }
}

/// The colors that VML and DrawingML know by name and that people use.
pub fn named(name: &str) -> Option<&'static str> {
    Some(match name {
        "black" => "000000",
        "white" => "FFFFFF",
        "red" => "FF0000",
        "green" => "008000",
        "lime" => "00FF00",
        "blue" => "0000FF",
        "yellow" => "FFFF00",
        "navy" => "000080",
        "gray" => "808080",
        "silver" => "C0C0C0",
        "maroon" => "800000",
        "purple" => "800080",
        "teal" => "008080",
        "olive" => "808000",
        "aqua" | "cyan" => "00FFFF",
        "fuchsia" | "magenta" => "FF00FF",
        "orange" => "FFA500",
        _ => return None,
    })
}

/// Applies the changes of brightness that are written inside a color.
fn changed(color: &str, changes: &Element) -> String {
    let part = |i: usize| f64::from(u8::from_str_radix(&color[i..i + 2], 16).unwrap_or(0)) / 255.0;
    let mut rgb = [part(0), part(2), part(4)];
    for change in changes.elements() {
        let Some(amount) = change.attr("val").and_then(|v| v.parse::<f64>().ok()) else {
            continue;
        };
        let amount = (amount / 100_000.0).clamp(0.0, 10.0);
        match change.name.as_str() {
            "a:lumMod" => rgb = with_lightness(rgb, |l| l * amount),
            "a:lumOff" => rgb = with_lightness(rgb, |l| l + amount),
            "a:shade" => rgb = rgb.map(|c| c * amount),
            "a:tint" => rgb = rgb.map(|c| 1.0 - (1.0 - c) * amount),
            _ => {}
        }
    }
    let [r, g, b] = rgb.map(|c| (c.clamp(0.0, 1.0) * 255.0).round() as u8);
    format!("{r:02X}{g:02X}{b:02X}")
}

/// Changes the lightness of a color and keeps its hue and saturation.
fn with_lightness(rgb: [f64; 3], change: impl Fn(f64) -> f64) -> [f64; 3] {
    let max = rgb.into_iter().fold(0.0, f64::max);
    let min = rgb.into_iter().fold(1.0, f64::min);
    let old = (max + min) / 2.0;
    let new = change(old).clamp(0.0, 1.0);
    let reach = |l: f64| 1.0 - (2.0 * l - 1.0).abs();
    let scale = if reach(old) == 0.0 {
        0.0
    } else {
        reach(new) / reach(old)
    };
    rgb.map(|c| new + (c - old) * scale)
}
