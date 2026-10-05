use ratatui::layout::{Constraint, Direction, Layout};

pub struct UiRects {
    pub header: ratatui::layout::Rect,
    pub mode_bar: ratatui::layout::Rect,
    pub input: ratatui::layout::Rect,
    pub bit_visualizer: ratatui::layout::Rect,
    pub result: ratatui::layout::Rect,
    pub error: ratatui::layout::Rect,
}

pub fn compute_layout(area: ratatui::layout::Rect) -> UiRects {
    let chunks = Layout::default()
        .direction(Direction::Vertical)
        .constraints([
            Constraint::Length(3),  // header: 1 content line (title + width chips)
            Constraint::Length(1),  // mode bar
            Constraint::Length(5),  // input: 3 content lines
            Constraint::Min(8),     // bit visualizer
            Constraint::Length(6),  // result: 4 content lines (bin/hex/dec/signed)
            Constraint::Length(1),  // error line
        ])
        .split(area);

    UiRects {
        header: chunks[0],
        mode_bar: chunks[1],
        input: chunks[2],
        bit_visualizer: chunks[3],
        result: chunks[4],
        error: chunks[5],
    }
}
