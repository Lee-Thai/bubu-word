//! Lines and boxes drawn in Word: how they are read, and that they stay as they were.

mod common;

use bubu_docx::{read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{
    Block, Dash, Document, Drawing, FloatAlign, Inline, Reference, ShapeKind, TextAnchor,
};
use common::{body, build, part, Parts};

const THEME: &str = r#"<a:theme><a:themeElements><a:clrScheme><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme><a:fmtScheme><a:lnStyleLst><a:ln w="6350"/><a:ln w="12700"/></a:lnStyleLst></a:fmtScheme></a:themeElements></a:theme>"#;

fn anchor(wrap: &str, content: &str) -> String {
    format!(
        r#"<w:drawing><wp:anchor behindDoc="0" relativeHeight="5"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>40000</wp:posOffset></wp:positionV><wp:extent cx="2000" cy="1000"/>{wrap}<wp:docPr id="1" name="x"/><a:graphic><a:graphicData uri="u">{content}</a:graphicData></a:graphic></wp:anchor></w:drawing>"#
    )
}

fn shape(preset: &str, transform: &str, look: &str, rest: &str) -> String {
    format!(
        r#"<wps:wsp><wps:spPr><a:xfrm{transform}><a:off x="100" y="50"/><a:ext cx="2000" cy="1000"/></a:xfrm><a:prstGeom prst="{preset}"/>{look}</wps:spPr>{rest}</wps:wsp>"#
    )
}

const NONE: &str = "<wp:wrapNone/>";
const LINE: &str = r#"<a:ln w="12700"><a:solidFill><a:srgbClr val="ff0000"/></a:solidFill><a:prstDash val="sysDash"/><a:tailEnd type="triangle"/></a:ln>"#;
const BOX: &str = r#"<wps:txbx><w:txbxContent><w:p><w:r><w:t>Số: 01</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr lIns="0" anchor="ctr"/>"#;

fn drawings(doc: &Document) -> Vec<Option<Drawing>> {
    let mut found = vec![];
    doc.visit_paragraphs(&mut |p| {
        for inline in &p.content {
            if let Inline::Opaque(o) = inline {
                found.push(o.drawing.as_deref().cloned());
            }
        }
    });
    found
}

/// Reads one run, and checks that saving does not change it.
fn read(content: &str) -> Option<Drawing> {
    let bytes = build(Parts {
        body: &format!("<w:p><w:r>{content}</w:r></w:p>"),
        theme: Some(THEME),
        ..Parts::default()
    });
    let doc = read_docx_bytes(&bytes).unwrap();
    let saved = write_docx_bytes(&doc, &bytes).unwrap();
    assert!(part(&saved, "word/document.xml").contains(content));
    let mut found = drawings(&doc);
    assert_eq!(found.len(), 1);
    found.remove(0)
}

fn vml(xml: &str) -> Option<Drawing> {
    read(&format!("<w:pict>{xml}</w:pict>"))
}

#[test]
fn reads_a_line() {
    let line = shape("line", r#" flipH="1""#, LINE, "");
    let drawing = read(&anchor(NONE, &line)).unwrap();
    let float = drawing.float.unwrap();
    assert_eq!((float.behind, float.order), (false, 5));
    assert_eq!(float.x.align, Some(FloatAlign::Center));
    assert_eq!(float.y.offset, 40_000);
    let line = &drawing.shapes[0];
    assert_eq!(line.kind, ShapeKind::Line);
    assert_eq!(
        (line.x, line.y, line.width, line.height),
        (2000, 0, -2000, 1000)
    );
    let stroke = line.stroke.as_ref().unwrap();
    assert_eq!((stroke.color.as_str(), stroke.width), ("FF0000", 12_700));
    assert_eq!(stroke.dash, Dash::Dash);
    assert_eq!((stroke.start_arrow, stroke.end_arrow), (false, true));
}

#[test]
fn takes_looks_from_the_theme() {
    let style = r#"<wps:style><a:lnRef idx="2"><a:schemeClr val="accent1"><a:shade val="50000"/></a:schemeClr></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef></wps:style>"#;
    let shape = read(&anchor(NONE, &shape("ellipse", "", "", style)))
        .unwrap()
        .shapes
        .remove(0);
    assert_eq!(shape.fill.as_deref(), Some("4472C4"));
    let stroke = shape.stroke.unwrap();
    assert_eq!((stroke.color.as_str(), stroke.width), ("223962", 12_700));

    let look = r#"<a:solidFill><a:schemeClr val="tx1"><a:lumMod val="50000"/><a:lumOff val="50000"/></a:schemeClr></a:solidFill><a:ln><a:noFill/></a:ln>"#;
    let shape = read(&anchor(NONE, &self::shape("rect", "", look, style)))
        .unwrap()
        .shapes
        .remove(0);
    assert_eq!(shape.fill.as_deref(), Some("808080"));
    assert_eq!(shape.stroke, None);
}

#[test]
fn reads_the_text_of_a_box() {
    let drawing = read(&anchor(NONE, &shape("rect", "", LINE, BOX))).unwrap();
    let text = drawing.shapes[0].text.as_ref().unwrap();
    assert_eq!(text.insets, [0, 45_720, 91_440, 45_720]);
    assert_eq!(text.anchor, TextAnchor::Center);
    let [Block::Paragraph(p)] = &text.blocks[..] else {
        panic!("one paragraph")
    };
    assert_eq!(p.plain_text(), "Số: 01");
}

/// A box in front of text that should flow around it would hide the text.
#[test]
fn boxes_with_text_around_stand_in_the_text() {
    let wrap = r#"<wp:wrapSquare wrapText="bothSides"/>"#;
    assert_eq!(
        read(&anchor(wrap, &shape("rect", "", LINE, BOX)))
            .unwrap()
            .float,
        None
    );
    assert!(read(&anchor(wrap, &shape("line", "", LINE, "")))
        .unwrap()
        .float
        .is_some());
}

#[test]
fn reads_groups() {
    let group = format!(
        r#"<wpg:wgp><wpg:cNvGrpSpPr/><wpg:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2000" cy="1000"/><a:chOff x="100" y="50"/><a:chExt cx="4000" cy="2000"/></a:xfrm></wpg:grpSpPr>{}{}</wpg:wgp>"#,
        shape("roundRect", "", LINE, ""),
        shape("line", "", LINE, ""),
    );
    let shapes = read(&anchor(NONE, &group)).unwrap().shapes;
    assert_eq!(shapes.len(), 2);
    assert_eq!(
        (shapes[0].x, shapes[0].y, shapes[0].width, shapes[0].height),
        (0, 0, 1000, 500)
    );
}

#[test]
fn leaves_what_it_cannot_draw_alone() {
    assert_eq!(read(&anchor(NONE, &shape("cloud", "", LINE, ""))), None);
    assert!(
        read(&anchor(NONE, &shape("cloud", "", LINE, BOX))).is_some(),
        "it has text"
    );
    assert_eq!(read(&anchor(NONE, "<c:chart/>")), None);
    assert_eq!(
        vml(
            r#"<v:shape type="_x0000_t75" style="width:1pt;height:1pt"><v:imagedata r:id="x"/></v:shape>"#
        ),
        None
    );
    assert_eq!(
        vml(
            r#"<v:shape type="_x0000_t136" style="width:1pt;height:1pt"><v:textpath string="MẬT"/></v:shape>"#
        ),
        None
    );
    assert_eq!(vml(r#"<v:rect style="width:NaNpt;height:1pt"/>"#), None);
    assert_eq!(vml(r#"<v:rect style="width:50%;height:1pt"/>"#), None);
}

/// New files hold every shape twice. The first way that can be shown counts.
#[test]
fn reads_the_first_known_alternative() {
    let old = r#"<w:pict><v:oval style="width:10pt;height:20pt"/></w:pict>"#;
    let both = |preset| {
        let new = anchor(NONE, &shape(preset, "", LINE, ""));
        read(&format!(
            r#"<mc:AlternateContent><mc:Choice Requires="wps">{new}</mc:Choice><mc:Fallback>{old}</mc:Fallback></mc:AlternateContent>"#
        ))
    };
    assert_eq!(both("line").unwrap().shapes[0].kind, ShapeKind::Line);
    assert_eq!(both("cloud").unwrap().shapes[0].kind, ShapeKind::Ellipse);
}

#[test]
fn reads_old_lines() {
    let line = vml(r##"<v:line style="position:absolute;z-index:-251658240;mso-position-horizontal:center;mso-position-horizontal-relative:margin" from="30pt,2pt" to="10pt,2pt" strokecolor="#f00 [2]" strokeweight="1.5pt"><v:stroke dashstyle="dash" endarrow="block"/></v:line>"##).unwrap();
    assert_eq!((line.width, line.height), (254_000, 0));
    let float = line.float.unwrap();
    assert_eq!((float.behind, float.order), (true, 251_658_240));
    assert_eq!(float.x.from, Reference::Margin);
    assert_eq!(float.x.align, Some(FloatAlign::Center));
    assert_eq!(
        (float.y.from, float.y.offset),
        (Reference::Paragraph, 25_400)
    );
    let shape = &line.shapes[0];
    assert_eq!((shape.x, shape.width), (254_000, -254_000));
    let stroke = shape.stroke.as_ref().unwrap();
    assert_eq!((stroke.color.as_str(), stroke.width), ("FF0000", 19_050));
    assert!(stroke.end_arrow);

    let arrow = vml(r##"<v:shapetype id="_x0000_t32"/><v:shape type="#_x0000_t32" style="position:absolute;margin-left:5pt;width:10pt;height:0;flip:x"/>"##).unwrap();
    assert_eq!(arrow.float.unwrap().x.offset, 63_500);
    assert_eq!(arrow.shapes[0].width, -127_000);
}

#[test]
fn reads_old_boxes_and_groups() {
    let text = r#"<v:textbox inset="0,1mm,,"><w:txbxContent><w:p/></w:txbxContent></v:textbox>"#;
    let boxed = vml(&format!(
        r##"<v:shape type="#_x0000_t202" style="width:1in;height:1cm;v-text-anchor:bottom" filled="f" stroked="f">{text}</v:shape>"##
    ))
    .unwrap();
    assert_eq!((boxed.width, boxed.height), (914_400, 360_000));
    assert_eq!(boxed.float, None);
    let shape = &boxed.shapes[0];
    assert_eq!((&shape.fill, &shape.stroke), (&None, &None));
    let text = shape.text.as_ref().unwrap();
    assert_eq!(text.insets, [0, 36_000, 91_440, 45_720]);
    assert_eq!(text.anchor, TextAnchor::Bottom);

    let group = vml(r#"<v:group style="position:absolute;width:100pt;height:50pt" coordorigin="10,0" coordsize="200,100"><v:rect style="left:10;top:20;width:100;height:40"/><v:line from="110,0" to="210,0"/><w10:wrap type="none"/></v:group>"#).unwrap();
    assert!(group.float.is_some());
    let [rect, line] = &group.shapes[..] else {
        panic!("two shapes")
    };
    assert_eq!((rect.x, rect.y, rect.width), (0, 127_000, 635_000));
    assert_eq!((line.x, line.width), (635_000, 635_000));
    assert_eq!(rect.fill.as_deref(), Some("FFFFFF"));
}

#[test]
fn survives_strange_numbers() {
    let far = vml(
        r#"<v:line style="position:absolute;z-index:-99999999999" from="1e300pt,0" to="-1e300pt,0"/>"#,
    );
    assert!(far.is_some());
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:r><w:pict/></w:r><w:r><w:drawing/></w:r></w:p>"#,
    ));
    assert_eq!(drawings(&doc.unwrap()), [None, None]);
}
