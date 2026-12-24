use bubu_layout::{paginate, Block, Flow, Page, Paragraph, Section};

fn text(lines: usize) -> Block {
    Block::Paragraph(Paragraph {
        parts: vec![vec![10.0; lines]],
        ..Paragraph::default()
    })
}

fn section(start: usize, height: f64) -> Section {
    Section {
        start,
        continuous: false,
        first_height: height,
        height,
    }
}

/// Block and line of the first line, section, and whether it is the first page of that.
fn shown(pages: &[Page]) -> Vec<(usize, usize, usize, bool)> {
    pages
        .iter()
        .map(|p| (p.start.block, p.start.line, p.section, p.first))
        .collect()
}

#[test]
fn every_section_starts_a_page_and_has_its_own_room() {
    let flow = Flow {
        // Tall, wide, tall.
        sections: vec![section(0, 100.0), section(1, 50.0), section(3, 100.0)],
        blocks: vec![text(3), text(3), text(4), text(12)],
    };
    assert_eq!(
        shown(&paginate(&flow)),
        [
            (0, 0, 0, true),
            (1, 0, 1, true),
            (2, 2, 1, false),
            (3, 0, 2, true),
            (3, 10, 2, false),
        ]
    );
}

#[test]
fn only_the_first_page_of_a_section_has_the_other_header() {
    let flow = Flow {
        sections: vec![
            section(0, 100.0),
            Section {
                first_height: 50.0,
                ..section(1, 100.0)
            },
        ],
        blocks: vec![text(1), text(20)],
    };
    let pages = paginate(&flow);
    let lines: Vec<_> = pages.iter().map(|p| p.start.line).collect();
    assert_eq!(lines, [0, 0, 5, 15]);
}

#[test]
fn a_continuous_section_stays_on_the_page() {
    let flow = Flow {
        sections: vec![
            section(0, 100.0),
            Section {
                continuous: true,
                first_height: 30.0,
                ..section(1, 50.0)
            },
        ],
        blocks: vec![text(4), text(13)],
    };
    // The first page keeps the room it has, and the section never has a first page.
    assert_eq!(
        shown(&paginate(&flow)),
        [(0, 0, 0, true), (1, 6, 1, false), (1, 11, 1, false)]
    );
}

#[test]
fn a_continuous_section_can_start_at_the_top_of_a_page() {
    let flow = Flow {
        sections: vec![
            section(0, 100.0),
            Section {
                continuous: true,
                ..section(1, 50.0)
            },
        ],
        blocks: vec![text(10), text(7)],
    };
    assert_eq!(
        shown(&paginate(&flow)),
        [(0, 0, 0, true), (1, 0, 1, true), (1, 5, 1, false)]
    );
}

#[test]
fn text_kept_with_the_next_does_not_follow_into_another_section() {
    let Block::Paragraph(heading) = text(1) else {
        unreachable!()
    };
    let heading = Block::Paragraph(Paragraph {
        keep_next: true,
        ..heading
    });
    let flow = Flow {
        sections: vec![section(0, 100.0), section(2, 100.0)],
        blocks: vec![text(5), heading, text(1)],
    };
    assert_eq!(shown(&paginate(&flow)), [(0, 0, 0, true), (2, 0, 1, true)]);
}

#[test]
fn a_page_break_before_a_section_adds_no_page() {
    let flow = Flow {
        sections: vec![section(0, 100.0), section(1, 100.0)],
        blocks: vec![
            Block::Paragraph(Paragraph {
                parts: vec![vec![10.0], vec![]],
                ..Paragraph::default()
            }),
            text(1),
        ],
    };
    assert_eq!(paginate(&flow).len(), 2);
}

#[test]
fn space_above_counts_where_a_section_starts() {
    let spaced = |lines: usize| match text(lines) {
        Block::Paragraph(p) => Block::Paragraph(Paragraph { before: 20.0, ..p }),
        table => table,
    };
    let flow = Flow {
        sections: vec![section(0, 100.0), section(1, 100.0)],
        blocks: vec![spaced(3), spaced(8), spaced(3)],
    };
    let pages = paginate(&flow);
    let found: Vec<_> = pages.iter().map(|p| (p.above, p.used)).collect();
    assert_eq!(found, [(20.0, 50.0), (20.0, 100.0), (0.0, 30.0)]);
}

#[test]
fn space_above_does_not_count_where_a_section_goes_on() {
    let spaced = Paragraph {
        parts: vec![vec![10.0; 3]],
        before: 20.0,
        ..Paragraph::default()
    };
    let flow = Flow {
        sections: vec![
            section(0, 100.0),
            Section {
                continuous: true,
                ..section(1, 100.0)
            },
        ],
        blocks: vec![text(10), Block::Paragraph(spaced)],
    };
    assert_eq!(paginate(&flow)[1].above, 0.0);
}
