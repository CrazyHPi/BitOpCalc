use ratatui::layout::Rect;
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, Borders, Paragraph};
use ratatui::Frame;

use crate::app::App;
use crate::app::Mode;
use crate::calc::bit_width::BitWidth;
use crate::calc::engine::Operator;

pub fn render(frame: &mut Frame, area: Rect, app: &App) {
    let block = Block::default()
        .borders(Borders::ALL)
        .title(" Bits (A | B -> R) ")
        .style(Style::default().fg(Color::White));

    let inner = block.inner(area);
    frame.render_widget(block, area);

    let bits = app.bit_width.num_bits();
    let rows = bits / 8;

    let mut lines: Vec<Line> = Vec::with_capacity(rows * 3 + 4);
    lines.push(build_bit_index_line(rows));

    let mut show_diff_legend = false;
    match app.mode {
        Mode::RealTime => {
            if let Some((a_val, b_val)) = app.real_time.get_operand_values(&app.bit_width) {
                let r_val = app.result.map(|r| r.value).unwrap_or(0);
                let diff = a_val ^ b_val;
                let b_unused = app.real_time.operator == Operator::Not;

                lines.push(build_bit_row(
                    a_val,
                    Some(diff),
                    &app.bit_width,
                    "A",
                    Color::Cyan,
                    false,
                ));
                lines.push(build_bit_row(
                    b_val,
                    if b_unused { None } else { Some(diff) },
                    &app.bit_width,
                    "B",
                    Color::Yellow,
                    b_unused,
                ));
                lines.push(build_separator(rows));
                lines.push(build_bit_row(
                    r_val,
                    None,
                    &app.bit_width,
                    "R",
                    Color::Green,
                    false,
                ));
                show_diff_legend = !b_unused;
            } else {
                lines.push(Line::from(vec![
                    Span::styled("  (no input)", Style::default().fg(Color::DarkGray))
                ]));
            }
        }
        Mode::Expression => {
            if let Some(result) = app.result {
                lines.push(build_bit_row(
                    result.value,
                    None,
                    &app.bit_width,
                    "R",
                    Color::Green,
                    false,
                ));
            } else {
                lines.push(Line::from(vec![
                    Span::styled("  (no result)", Style::default().fg(Color::DarkGray))
                ]));
            }
        }
    }

    lines.push(build_legend(show_diff_legend));

    let paragraph = Paragraph::new(lines);
    frame.render_widget(paragraph, inner);
}

/// Column ruler aligned with the bit grid: 2-char label + 8-bit groups joined by single spaces.
fn build_bit_index_line(rows: usize) -> Line<'static> {
    let mut spans = vec![Span::raw("  ")];
    for i in 0..rows {
        let high_bit = (rows - 1 - i) * 8 + 7;
        let low_bit = (rows - 1 - i) * 8;
        spans.push(Span::styled(
            format!("{:>3}..{:<3}", high_bit, low_bit),
            Style::default().fg(Color::DarkGray),
        ));
        if i + 1 < rows {
            spans.push(Span::raw(" "));
        }
    }
    Line::from(spans)
}

/// One A/B/R row. Bits set in `diff_mask` are underlined (where A and B differ).
fn build_bit_row(
    value: u64,
    diff_mask: Option<u64>,
    bit_width: &BitWidth,
    label: &str,
    label_color: Color,
    dimmed: bool,
) -> Line<'static> {
    let bits = bit_width.num_bits();
    let rows = bits / 8;
    let hex_str = bit_width.format_hex(value);

    let mut spans: Vec<Span> = Vec::new();
    spans.push(Span::styled(
        format!("{} ", label),
        if dimmed {
            Style::default().fg(Color::DarkGray)
        } else {
            Style::default().fg(label_color).add_modifier(Modifier::BOLD)
        },
    ));

    for byte_idx in (0..rows).rev() {
        let base_bit = byte_idx * 8;
        for bit_in_byte in (0..8).rev() {
            let bit_pos = base_bit + bit_in_byte;
            let bit = (value >> bit_pos) & 1;
            let differs = diff_mask.map(|d| (d >> bit_pos) & 1 == 1).unwrap_or(false);

            let mut style = if dimmed {
                Style::default().fg(Color::DarkGray)
            } else if bit == 1 {
                Style::default().fg(label_color).add_modifier(Modifier::BOLD)
            } else {
                Style::default().fg(Color::DarkGray)
            };
            if differs {
                style = style.add_modifier(Modifier::UNDERLINED);
            }
            spans.push(Span::styled(if bit == 1 { "1" } else { "0" }, style));
        }
        if byte_idx > 0 {
            spans.push(Span::raw(" "));
        }
    }

    spans.push(Span::styled(
        format!("   = {}", hex_str),
        Style::default().fg(Color::DarkGray),
    ));

    Line::from(spans)
}

fn build_separator(rows: usize) -> Line<'static> {
    // Matches the bit-grid width: 2 (label) + 8 bits per byte + 1 space between bytes.
    let width = 2 + rows * 9 - 1;
    Line::from(Span::styled(
        "-".repeat(width),
        Style::default().fg(Color::DarkGray),
    ))
}

fn build_legend(show_diff: bool) -> Line<'static> {
    let dim = Style::default().fg(Color::DarkGray);
    let mut spans = vec![
        Span::styled("  1", Style::default().fg(Color::Green).add_modifier(Modifier::BOLD)),
        Span::styled(" = set   ", dim),
        Span::styled("0", dim),
        Span::styled(" = unset", dim),
    ];
    if show_diff {
        spans.push(Span::styled("   ", dim));
        spans.push(Span::styled(
            "_",
            dim.add_modifier(Modifier::UNDERLINED),
        ));
        spans.push(Span::styled(" = A^B", dim));
    }
    Line::from(spans)
}
