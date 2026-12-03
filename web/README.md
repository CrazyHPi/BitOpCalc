# BitOpCalc — Web Edition

A browser port of the BitOpCalc TUI: same bitwise semantics, same two modes, rebuilt as a bench
instrument — paper chassis, one dark display well, one signal accent, and a register you can click.

No build step, no dependencies — four static files.

## Run

```sh
# just open it
start web/index.html          # Windows
open web/index.html           # macOS
xdg-open web/index.html       # Linux

# or serve it (needed only if you want clipboard writes on file:// to behave
# like a normal origin — everything else works from the filesystem)
python -m http.server -d web 8000
```

## Deploy

**https://calc.crazyh.fun**


## Design

The instrument reads top to bottom the way the hardware would:

1. **Masthead** — wordmark, mode switch, width selector, help.
2. **Display well** — the result, in a recessed dark window: hex as the hero with unsigned beside it;
   the binary string and the signed reading are optional extras (see Settings).
3. **Console** — operands and the operator keypad on the left, the bit register on the right.
4. **Spec band** — the arithmetic contract of the active width: mask, unsigned max, signed range.
5. **Colophon** — keyboard hints.

### Width

**auto** (on by default) sets the width to the smallest of 8 / 16 / 32 / 64 that holds the operands:
`100` stays 8-bit, `256` moves to 16-bit, `65536` to 32-bit. Picking a width — or pressing `F1`–`F4` /
`1`–`4` — pins that width and switches auto off; pressing **auto** hands control back.

Real-time mode sizes to the operands, not the result: the result is already masked to the active
width, so it can never ask for a wider one. Expression mode has no operand pair, so it sizes to the
evaluated value instead.

Every rule in the layout is a hairline; there are no cards floating on a background. The register
encodes its three rows by *fill weight*, not hue: A is solid ink, B is mid grey, R is the one signal
orange. The single orange accent marks only functional state — the active operator, the active width,
the active bit, the result row.

At 64 bits the cells are ~8px wide, where digits stop being legible, so the register drops the glyphs
and shows the raw bit pattern instead; the binary readout and the byte ledger carry the digits.

### Tweaks

The **Settings** chip in the bottom-right corner switches five things, persisted to `localStorage`:

| Setting | Values | Default | Effect |
| --- | --- | --- | --- |
| Surface | Paper / Ink | Paper | Paper is a light chassis with a dark display; Ink is the ET66 inversion — dark body, backlit light display |
| Density | Roomy / Compact | Roomy | Section padding, key height, row spacing |
| Bench grid | On / Off | On | The engineering grid on the surface behind the instrument |
| Binary row | On / Off | Off | The full bit string under the hex value |
| Signed value | On / Off | Off | The two's-complement reading beside the unsigned one |

The readout ships lean: **hex + unsigned**. Binary and signed are opt-in, and stay that way across
reloads. Both can be shown at once, and the display reflows to fit whichever are visible.

## What differs from the TUI

The calculation core is a direct port, so results match the Rust version bit for bit. The interface
is where the web build diverges:

| TUI | Web |
| --- | --- |
| Type into the focused field, `←`/`→` to move focus | Three always-editable inputs and an operator keypad |
| `↑`/`↓` cycles the operator | Operator keys; `↑`/`↓` still work when no input is focused |
| `F1`–`F4` set the width | Width keys; `F1`–`F4` and `1`–`4` both work, and auto-width follows the operands until you pick one |
| `Tab` switches mode | Mode switch; `M` also works |
| Bit grid is read-only | **Click any A or B bit to toggle it** |
| — | Byte ledger, popcount per operand, A^B difference count, width spec band |
| — | Click a result cell to copy it |

## Behaviour preserved from the Rust implementation

- Real-time results are masked to the active width; `~` ignores B.
- A shift distance `>=` the width sets the **overflow** flag and yields `0` (the shift is clamped to
  the width, then masked).
- Partial input such as `0x` is treated as `0`; the operand's parsed hex readout flags invalid input.
- Expression mode evaluates at full 64-bit width, right-associative shifts, precedence
  `|` < `^` < `&` < `<<`/`>>` < `~`, and reports no overflow.
- Numbers accept `0xFF`, `0b1010`, and decimal.

`BigInt` is used throughout so 64-bit values and signed reinterpretation stay exact — JavaScript's
`Number` cannot represent them.

## Files

```
web/
  index.html   markup: masthead, display well, console, spec band, help, tweaks
  styles.css   the whole design system (tokens, both surfaces, container-query bit sizing)
  app.js       BigInt engine, expression parser, rendering, event wiring
  tweaks.js    surface / density / grid switches, persisted
```
