use ratatui::layout::Rect;
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, Borders, Paragraph};
use ratatui::Frame;

use crate::app::App;
use crate::calc::engine::Operator;
use crate::calc::parse_number;
use crate::input::real_time::OperandField;

const FIELD_W: usize = 16;
const OP_W: usize = 12; // fits the longest operator name ("SHIFT RIGHT")

pub fn render(frame: &mut Frame, area: Rect, app: &App) {
    let block = Block::default()
        .borders(Borders::ALL)
        .title(" Input ")
        .style(Style::default().fg(Color::White));

    let lines = match app.mode {
        crate::app::Mode::RealTime => render_real_time(app),
        crate::app::Mode::Expression => render_expression(app),
    };

    let paragraph = Paragraph::new(lines).block(block);
    frame.render_widget(paragraph, area);
}

fn field_cell(text: &str, focused: bool, empty: bool, width: usize) -> Span<'static> {
    let padded = format!("{:^width$}", text, width = width);
    if focused {
        Span::styled(
            padded,
            Style::default().add_modifier(Modifier::REVERSED | Modifier::BOLD),
        )
    } else if empty {
        Span::styled(padded, Style::default().fg(Color::DarkGray))
    } else {
        Span::raw(padded)
    }
}

fn render_real_time(app: &App) -> Vec<Line<'static>> {
    let state = &app.real_time;
    let mask = app.bit_width.mask();

    let a_val = parse_number(&state.operand_a).unwrap_or(0) & mask;
    let b_val = parse_number(&state.operand_b).unwrap_or(0) & mask;

    let b_unused = state.operator == Operator::Not;
    let is_shift = matches!(state.operator, Operator::ShiftLeft | Operator::ShiftRight);

    let a_text = if state.operand_a.is_empty() {
        "(empty)".to_string()
    } else {
        state.operand_a.clone()
    };
    let b_text = if state.operand_b.is_empty() {
        "(empty)".to_string()
    } else {
        state.operand_b.clone()
    };

    let line1 = Line::from(vec![
        Span::raw("  "),
        field_cell(
            &a_text,
            state.focused_field == OperandField::A,
            state.operand_a.is_empty(),
            FIELD_W,
        ),
        Span::raw("  "),
        field_cell(
            state.operator.symbol(),
            state.focused_field == OperandField::Operator,
            false,
            OP_W,
        ),
        Span::raw("  "),
        field_cell(
            &b_text,
            state.focused_field == OperandField::B,
            state.operand_b.is_empty() || b_unused,
            FIELD_W,
        ),
    ]);

    let dim = Style::default().fg(Color::DarkGray);
    let b_hex = if b_unused {
        "unused".to_string()
    } else {
        app.bit_width.format_hex(b_val)
    };
    let line2 = if state.operand_a.is_empty() && state.operand_b.is_empty() {
        Line::from(Span::styled(
            "  accepts  0x1F (hex)   0b1010 (bin)   255 (dec)",
            dim,
        ))
    } else {
        Line::from(vec![
            Span::raw("  "),
            Span::styled(format!("{:^width$}", app.bit_width.format_hex(a_val), width = FIELD_W), dim),
            Span::raw("  "),
            Span::styled(format!("{:^width$}", state.operator.name(), width = OP_W), dim),
            Span::raw("  "),
            Span::styled(format!("{:^width$}", b_hex, width = FIELD_W), dim),
        ])
    };

    let focus_label = match state.focused_field {
        OperandField::A => "A (left operand)",
        OperandField::Operator => "Op (operator)",
        OperandField::B => "B (right operand)",
    };
    let op_hint = if b_unused {
        "  [~ ignores B]"
    } else if is_shift {
        "  [B = shift distance]"
    } else {
        ""
    };
    let line3 = Line::from(vec![
        Span::styled(
            format!("  [L/R] Focus: {} ", focus_label),
            Style::default().fg(Color::Yellow),
        ),
        Span::styled(format!("[U/D] Op{}", op_hint), dim),
    ]);

    vec![line1, line2, line3]
}

fn render_expression(app: &App) -> Vec<Line<'static>> {
    // Block cursor via reversed space: avoids ambiguous-width glyphs breaking layout
    let cursor = if app.cursor_visible {
        Span::styled(" ", Style::default().add_modifier(Modifier::REVERSED))
    } else {
        Span::raw(" ")
    };

    let line1 = Line::from(vec![
        Span::styled("  Expr: ", Style::default().fg(Color::Cyan)),
        Span::raw(app.expression.input.clone()),
        cursor,
    ]);
    let line2 = Line::from(Span::styled(
        "  [Enter] Evaluate  [Esc] Clear",
        Style::default().fg(Color::DarkGray),
    ));

    vec![line1, line2, Line::from(Span::raw(""))]
}
