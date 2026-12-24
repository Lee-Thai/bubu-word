use bubu_docx_model::{
    Align, LineRule, ParagraphBorder, ParagraphBorders, ParagraphProps, RunProps, TabAlign,
    TabLeader, TabStop, VertAlign,
};

use crate::schema_order;
use crate::xml::escape_attr;

fn val(name: &str, value: &str) -> String {
    format!("<w:{name} w:val=\"{}\"/>", escape_attr(value))
}

fn toggle(name: &str, on: bool) -> String {
    if on {
        format!("<w:{name}/>")
    } else {
        val(name, "0")
    }
}

/// Children of `w:pPr`, in schema order.
pub fn paragraph_props(p: &ParagraphProps, section: Option<&str>) -> String {
    let mut known: Vec<(&str, String)> = Vec::new();
    if let Some(style) = &p.style {
        known.push(("pStyle", val("pStyle", style)));
    }
    if let Some(list) = p.list {
        let xml = format!(
            "<w:numPr><w:ilvl w:val=\"{}\"/><w:numId w:val=\"{}\"/></w:numPr>",
            list.level, list.num_id
        );
        known.push(("numPr", xml));
    }
    if let Some(borders) = &p.borders {
        known.push(("pBdr", write_borders(borders)));
    }
    if let Some(tabs) = p.tabs.as_deref().filter(|t| !t.is_empty()) {
        known.push(("tabs", write_tabs(tabs)));
    }
    let mut spacing = String::new();
    if let Some(v) = p.space_before {
        spacing.push_str(&format!(" w:before=\"{v}\""));
    }
    if let Some(v) = p.space_after {
        spacing.push_str(&format!(" w:after=\"{v}\""));
    }
    if let Some(line) = p.line {
        let rule = match line.rule {
            LineRule::Auto => "auto",
            LineRule::Exact => "exact",
            LineRule::AtLeast => "atLeast",
        };
        spacing.push_str(&format!(" w:line=\"{}\" w:lineRule=\"{rule}\"", line.value));
    }
    if !spacing.is_empty() {
        known.push(("spacing", format!("<w:spacing{spacing}/>")));
    }
    for (name, value) in [
        ("contextualSpacing", p.contextual_spacing),
        ("keepNext", p.keep_next),
        ("keepLines", p.keep_lines),
        ("pageBreakBefore", p.page_break_before),
        ("widowControl", p.widow_control),
    ] {
        if let Some(on) = value {
            known.push((name, toggle(name, on)));
        }
    }
    let mut indent = String::new();
    if let Some(v) = p.indent_left {
        indent.push_str(&format!(" w:left=\"{v}\""));
    }
    if let Some(v) = p.indent_right {
        indent.push_str(&format!(" w:right=\"{v}\""));
    }
    match p.indent_first {
        Some(v) if v < 0 => indent.push_str(&format!(" w:hanging=\"{}\"", v.unsigned_abs())),
        Some(v) => indent.push_str(&format!(" w:firstLine=\"{v}\"")),
        None => {}
    }
    if !indent.is_empty() {
        known.push(("ind", format!("<w:ind{indent}/>")));
    }
    if let Some(align) = p.align {
        let value = match align {
            Align::Left => "left",
            Align::Center => "center",
            Align::Right => "right",
            Align::Justify => "both",
        };
        known.push(("jc", val("jc", value)));
    }
    if let Some(mark) = &p.mark {
        known.push(("rPr", format!("<w:rPr>{}</w:rPr>", run_props(mark))));
    }
    if let Some(section) = section {
        known.push(("sectPr", section.to_string()));
    }
    schema_order::merge(schema_order::PARAGRAPH, known, &p.extra)
}

fn write_tabs(tabs: &[TabStop]) -> String {
    let stops = tabs.iter().map(|tab| {
        let align = match tab.align {
            TabAlign::Left => "left",
            TabAlign::Center => "center",
            TabAlign::Right => "right",
            TabAlign::Decimal => "decimal",
            TabAlign::Bar => "bar",
            TabAlign::Clear => "clear",
        };
        let leader = match tab.leader {
            None => "",
            Some(TabLeader::Dot) => " w:leader=\"dot\"",
            Some(TabLeader::Hyphen) => " w:leader=\"hyphen\"",
            Some(TabLeader::Underscore) => " w:leader=\"underscore\"",
            Some(TabLeader::Heavy) => " w:leader=\"heavy\"",
            Some(TabLeader::MiddleDot) => " w:leader=\"middleDot\"",
        };
        format!("<w:tab w:val=\"{align}\"{leader} w:pos=\"{}\"/>", tab.pos)
    });
    format!("<w:tabs>{}</w:tabs>", stops.collect::<String>())
}

fn write_borders(b: &ParagraphBorders) -> String {
    let side = |name: &str, border: &Option<ParagraphBorder>| match border {
        Some(b) => format!(
            "<w:{name} w:val=\"{}\" w:sz=\"{}\" w:space=\"{}\" w:color=\"{}\"/>",
            escape_attr(&b.style),
            b.size,
            b.space,
            escape_attr(b.color.as_deref().unwrap_or("auto")),
        ),
        None => String::new(),
    };
    format!(
        "<w:pBdr>{}{}{}{}{}{}</w:pBdr>",
        side("top", &b.top),
        side("left", &b.left),
        side("bottom", &b.bottom),
        side("right", &b.right),
        side("between", &b.between),
        b.extra.concat(),
    )
}

/// Children of `w:rPr`, in schema order.
pub fn run_props(r: &RunProps) -> String {
    let mut known: Vec<(&str, String)> = Vec::new();
    if let Some(style) = &r.style {
        known.push(("rStyle", val("rStyle", style)));
    }
    if let Some(font) = &r.font {
        let f = escape_attr(font);
        let xml =
            format!("<w:rFonts w:ascii=\"{f}\" w:hAnsi=\"{f}\" w:eastAsia=\"{f}\" w:cs=\"{f}\"/>");
        known.push(("rFonts", xml));
    }
    if let Some(on) = r.bold {
        known.push(("b", toggle("b", on)));
        known.push(("bCs", toggle("bCs", on)));
    }
    if let Some(on) = r.italic {
        known.push(("i", toggle("i", on)));
        known.push(("iCs", toggle("iCs", on)));
    }
    if let Some(on) = r.strike {
        known.push(("strike", toggle("strike", on)));
    }
    if let Some(color) = &r.color {
        known.push(("color", val("color", color)));
    }
    if let Some(size) = r.size {
        known.push(("sz", val("sz", &size.to_string())));
        known.push(("szCs", val("szCs", &size.to_string())));
    }
    if let Some(highlight) = &r.highlight {
        known.push(("highlight", val("highlight", highlight)));
    }
    if let Some(shading) = &r.shading {
        let fill = escape_attr(shading);
        let xml = format!("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{fill}\"/>");
        known.push(("shd", xml));
    }
    if let Some(underline) = &r.underline {
        known.push(("u", val("u", underline)));
    }
    if let Some(align) = r.vert_align {
        let value = match align {
            VertAlign::Super => "superscript",
            VertAlign::Sub => "subscript",
        };
        known.push(("vertAlign", val("vertAlign", value)));
    }
    schema_order::merge(schema_order::RUN, known, &r.extra)
}
