/* ============================================================
   BitOpCalc — web edition
   BigInt-backed bitwise engine + UI wiring.
   ============================================================ */

(() => {
  "use strict";

  const U64_MASK = (1n << 64n) - 1n;

  const OPS = {
    and: { symbol: "&", name: "AND" },
    or: { symbol: "|", name: "OR" },
    xor: { symbol: "^", name: "XOR" },
    not: { symbol: "~", name: "NOT" },
    shl: { symbol: "<<", name: "SHIFT LEFT" },
    shr: { symbol: ">>", name: "SHIFT RIGHT" },
  };
  const OP_ORDER = ["and", "or", "xor", "not", "shl", "shr"];

  /* ---------------- number helpers ---------------- */

  function maskFor(width) {
    return (1n << BigInt(width)) - 1n;
  }

  function lowBits(value, width) {
    return value & maskFor(width);
  }

  /** Mirrors calc::parse_number: empty -> 0, invalid -> null. */
  function parseNumberLoose(raw) {
    const s = String(raw).trim();
    if (s === "") return 0n;

    let value;
    if (s.startsWith("0x") || s.startsWith("0X")) {
      const body = s.slice(2);
      if (!/^[0-9a-fA-F]+$/.test(body)) return null;
      value = BigInt("0x" + body);
    } else if (s.startsWith("0b") || s.startsWith("0B")) {
      const body = s.slice(2);
      if (!/^[01]+$/.test(body)) return null;
      value = BigInt("0b" + body);
    } else {
      if (!/^[0-9]+$/.test(s)) return null;
      value = BigInt(s);
    }

    return value <= U64_MASK ? value : null;
  }

  function formatHex(value, width) {
    return "0x" + value.toString(16).toUpperCase().padStart(width / 4, "0");
  }

  function formatBinary(value, width) {
    const v = lowBits(value, width);
    let out = "";
    for (let i = width - 1; i >= 0; i--) {
      out += (v >> BigInt(i)) & 1n ? "1" : "0";
      if (i > 0 && i % 4 === 0) out += " ";
    }
    return out;
  }

  function binaryHTML(value, width) {
    const v = lowBits(value, width);
    let html = "";
    for (let i = width - 1; i >= 0; i--) {
      const one = ((v >> BigInt(i)) & 1n) === 1n;
      html += `<span class="${one ? "one" : "zero"}">${one ? "1" : "0"}</span>`;
      if (i > 0 && i % 4 === 0) html += '<span class="sp"> </span>';
    }
    return html;
  }

  function signedValue(value, width) {
    const v = lowBits(value, width);
    const signBit = 1n << BigInt(width - 1);
    return v & signBit ? v - (1n << BigInt(width)) : v;
  }

  function popcount(value, width) {
    let v = lowBits(value, width);
    let count = 0;
    while (v > 0n) {
      count += Number(v & 1n);
      v >>= 1n;
    }
    return count;
  }

  /* ---------------- real-time engine ---------------- */

  function computeRealtime() {
    const { a, b, op } = state.realtime;
    if (a === "" && b === "") return null;

    const av = parseNumberLoose(a) ?? 0n;
    const bv = parseNumberLoose(b) ?? 0n;
    const bits = BigInt(state.width);
    const mask = maskFor(state.width);

    let value = 0n;
    let overflow = false;

    switch (op) {
      case "and":
        value = av & bv;
        break;
      case "or":
        value = av | bv;
        break;
      case "xor":
        value = av ^ bv;
        break;
      case "not":
        value = ~av;
        break;
      case "shl":
      case "shr": {
        const dist = bv < bits ? bv : bits;
        overflow = bv >= bits;
        value = op === "shl" ? av << dist : av >> dist;
        break;
      }
    }

    return { value: value & mask, overflow };
  }

  /* ---------------- expression engine ---------------- */

  const PRECEDENCE = { or: 1, xor: 2, and: 3, shl: 4, shr: 4 };
  const TOKEN_NAMES = {
    and: "&",
    or: "|",
    xor: "^",
    not: "~",
    shl: "<<",
    shr: ">>",
    lparen: "(",
    rparen: ")",
  };

  function describeToken(token) {
    return token.type === "num" ? `Number(${token.value})` : TOKEN_NAMES[token.type] || token.type;
  }

  function parseNumberStrict(raw) {
    let value;
    if (raw.startsWith("0x") || raw.startsWith("0X")) {
      const body = raw.slice(2);
      if (!/^[0-9a-fA-F]+$/.test(body)) throw new Error(`Invalid hex number: ${body}`);
      value = BigInt("0x" + body);
    } else if (raw.startsWith("0b") || raw.startsWith("0B")) {
      const body = raw.slice(2);
      if (!/^[01]+$/.test(body)) throw new Error(`Invalid binary number: ${body}`);
      value = BigInt("0b" + body);
    } else {
      if (!/^[0-9]+$/.test(raw)) throw new Error(`Invalid number: ${raw}`);
      value = BigInt(raw);
    }
    if (value > U64_MASK) throw new Error(`Invalid number: ${raw}`);
    return value;
  }

  function tokenize(src) {
    const tokens = [];
    let i = 0;

    while (i < src.length) {
      const ch = src[i];

      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      if (/[0-9a-fA-F]/.test(ch)) {
        let j = i;
        while (j < src.length && /[0-9a-fA-FxXbB]/.test(src[j])) j++;
        const raw = src.slice(i, j);
        tokens.push({ type: "num", value: parseNumberStrict(raw) });
        i = j;
        continue;
      }

      switch (ch) {
        case "&":
          tokens.push({ type: "and" });
          i++;
          break;
        case "|":
          tokens.push({ type: "or" });
          i++;
          break;
        case "^":
          tokens.push({ type: "xor" });
          i++;
          break;
        case "~":
          tokens.push({ type: "not" });
          i++;
          break;
        case "(":
          tokens.push({ type: "lparen" });
          i++;
          break;
        case ")":
          tokens.push({ type: "rparen" });
          i++;
          break;
        case "<":
          if (src[i + 1] === "<") {
            tokens.push({ type: "shl" });
            i += 2;
          } else {
            throw new Error("Expected '<<' for left shift");
          }
          break;
        case ">":
          if (src[i + 1] === ">") {
            tokens.push({ type: "shr" });
            i += 2;
          } else {
            throw new Error("Expected '>>' for right shift");
          }
          break;
        default:
          throw new Error(`Unexpected character: '${ch}'`);
      }
    }

    return tokens;
  }

  class ExpressionParser {
    constructor(tokens) {
      this.tokens = tokens;
      this.pos = 0;
    }

    parse() {
      const expr = this.parseExpression(0);
      if (this.pos < this.tokens.length) {
        throw new Error(`Unexpected token after expression: ${describeToken(this.tokens[this.pos])}`);
      }
      return expr;
    }

    parseExpression(minPrec) {
      let lhs = this.parsePrimary();

      while (this.pos < this.tokens.length) {
        const token = this.tokens[this.pos];
        const prec = PRECEDENCE[token.type];
        // Only the five binary operators continue the loop; `)` and numbers stop it.
        if (prec === undefined || prec < minPrec) break;

        this.pos++;
        const nextPrec = token.type === "shl" || token.type === "shr" ? prec : prec + 1;
        const rhs = this.parseExpression(nextPrec);
        lhs = { kind: "binary", op: token.type, lhs, rhs };
      }

      return lhs;
    }

    parsePrimary() {
      if (this.pos >= this.tokens.length) throw new Error("Unexpected end of expression");

      const token = this.tokens[this.pos];

      if (token.type === "num") {
        this.pos++;
        return { kind: "num", value: token.value };
      }

      if (token.type === "lparen") {
        this.pos++;
        const expr = this.parseExpression(0);
        if (this.pos >= this.tokens.length || this.tokens[this.pos].type !== "rparen") {
          throw new Error("Mismatched parentheses");
        }
        this.pos++;
        return expr;
      }

      if (token.type === "not") {
        this.pos++;
        return { kind: "not", expr: this.parseExpression(5) };
      }

      throw new Error(`Unexpected token: ${describeToken(token)}`);
    }
  }

  function evalAst(node) {
    if (node.kind === "num") return node.value;
    if (node.kind === "not") return ~evalAst(node.expr) & U64_MASK;

    const lhs = evalAst(node.lhs);
    const rhs = evalAst(node.rhs);

    switch (node.op) {
      case "and":
        return lhs & rhs;
      case "or":
        return lhs | rhs;
      case "xor":
        return lhs ^ rhs;
      case "shl":
        return rhs >= 64n ? 0n : (lhs << rhs) & U64_MASK;
      case "shr":
        return rhs >= 64n ? 0n : lhs >> rhs;
      default:
        throw new Error(`Unknown operator: ${node.op}`);
    }
  }

  function evalExpression(src) {
    const trimmed = src.trim();
    if (trimmed === "") throw new Error("Empty expression");

    const tokens = tokenize(trimmed);
    if (tokens.length === 0) throw new Error("Empty expression");

    return evalAst(new ExpressionParser(tokens).parse());
  }

  /* ---------------- state ---------------- */

  const state = {
    mode: "realtime",
    width: 32,
    autoWidth: true,
    realtime: { a: "", b: "", op: "and" },
    realtimeResult: null,
    expression: { input: "", result: null, error: null },
    helpOpen: false,
    lastReadoutKey: null,
  };

  function activeResult() {
    return state.mode === "realtime" ? state.realtimeResult : state.expression.result;
  }

  /* ---------------- elements ---------------- */

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const els = {
    seg: $(".segmented"),
    modeBtns: $$(".seg-btn"),
    widthBtns: $$(".width-btn"),
    autoBtn: $("#width-auto"),
    helpBtn: $("#help-btn"),
    helpOverlay: $("#help-overlay"),
    helpClose: $("#help-close"),

    realtimePanel: $("#realtime-panel"),
    expressionPanel: $("#expression-panel"),

    operandA: $("#operand-a"),
    operandB: $("#operand-b"),
    aHex: $("#a-hex"),
    bHex: $("#b-hex"),
    opSymbol: $("#op-symbol"),
    opName: $("#op-name"),
    opBtns: $$(".op-btn"),

    exprShell: $("#expr-shell"),
    exprInput: $("#expr-input"),
    exprRun: $("#expr-run"),
    exprError: $("#expr-error"),
    chips: $$(".chip"),

    bitfield: $("#bitfield"),
    ruler: $("#bit-ruler"),
    rowA: $("#row-a"),
    rowB: $("#row-b"),
    rowR: $("#row-r"),
    separator: $("#bit-separator"),
    bitfieldNote: $("#bitfield-note"),
    ledgerCells: $("#ledger-cells"),
    ledgerNote: $("#ledger-note"),
    pcA: $("#pc-a"),
    pcB: $("#pc-b"),
    pcR: $("#pc-r"),
    pcDiff: $("#pc-diff"),

    readoutGrid: $("#readout-grid"),
    readoutMode: $("#readout-mode"),
    overflowBadge: $("#overflow-badge"),
    outBinary: $("#out-binary"),
    outHex: $("#out-hex"),
    outUnsigned: $("#out-unsigned"),
    outSigned: $("#out-signed"),

    specWidth: $("#spec-width"),
    specMask: $("#spec-mask"),
    specUmax: $("#spec-umax"),
    specSigned: $("#spec-signed"),
  };

  /* ---------------- rendering ---------------- */

  function setChip(el, raw) {
    el.classList.remove("is-empty", "is-invalid", "is-unused");

    if (raw.trim() === "") {
      el.textContent = formatHex(0n, state.width);
      el.classList.add("is-empty");
      el.title = "empty — treated as 0";
      return;
    }

    const parsed = parseNumberLoose(raw);
    if (parsed === null) {
      el.textContent = "invalid → 0";
      el.classList.add("is-invalid");
      el.title = "unrecognised input — treated as 0";
      return;
    }

    const masked = lowBits(parsed, state.width);
    el.textContent = formatHex(masked, state.width);
    el.title = `parsed: ${masked}`;
  }

  /**
   * Shrink long operands so the whole value stays visible without clipping.
   * Plex Mono advances exactly 0.6em per character, so the largest size that
   * fits is the field's content width divided by 0.6 × the character count.
   */
  function fitInput(input) {
    const avail = input.clientWidth - 26; // padding + border + caret
    if (avail <= 0) return;

    const maxSize = 19;
    const chars = Math.max(input.value.length, 1);
    const size = Math.min(maxSize, Math.floor(avail / (0.6 * chars)));

    // Above the floor the stylesheet clamp wins; below it we set an explicit size.
    input.style.fontSize = size >= maxSize ? "" : Math.max(10, size) + "px";
    input.title = input.value;
  }

  /** Rewrite an operand as plain decimal once the user is done with it. */
  function normalizeOperand(input) {
    if (input.value.trim() === "") return;

    const parsed = parseNumberLoose(input.value);
    if (parsed === null) return;

    const text = parsed.toString();
    if (input.value === text) return;

    input.value = text;
    if (input === els.operandA) state.realtime.a = text;
    else state.realtime.b = text;

    updateRealtime();
  }

  function renderRealtimeUI() {
    const { a, b, op } = state.realtime;

    fitInput(els.operandA);
    fitInput(els.operandB);
    setChip(els.aHex, a);

    const bUnused = op === "not";
    els.operandB.classList.toggle("is-unused", bUnused);

    if (bUnused) {
      els.bHex.textContent = "unused";
      els.bHex.classList.remove("is-empty", "is-invalid");
      els.bHex.classList.add("is-unused");
      els.bHex.title = "NOT ignores the right operand";
    } else {
      els.bHex.classList.remove("is-unused");
      setChip(els.bHex, b);
    }

    els.opSymbol.textContent = OPS[op].symbol;
    els.opName.textContent = OPS[op].name;

    for (const btn of els.opBtns) {
      const active = btn.dataset.op === op;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function rulerHTML(width) {
    let html = '<span class="ruler-spacer" aria-hidden="true"></span>';
    for (let byte = width / 8 - 1; byte >= 0; byte--) {
      const hi = byte * 8 + 7;
      const lo = byte * 8;
      html += `<span class="ruler-group"><b>${hi}</b><i>..${lo}</i></span>`;
    }
    return html;
  }

  function rowHTML(row, value, diff, interactive, disabled, width) {
    let html = `<span class="bit-label">${row.toUpperCase()}</span>`;

    for (let byte = width / 8 - 1; byte >= 0; byte--) {
      html += '<div class="byte-group">';
      for (let inByte = 7; inByte >= 0; inByte--) {
        const bit = byte * 8 + inByte;
        const isSet = ((value >> BigInt(bit)) & 1n) === 1n;
        const isDiff = diff !== null && ((diff >> BigInt(bit)) & 1n) === 1n;
        const classes = "bit" + (isSet ? " is-set" : "") + (isDiff ? " is-diff" : "");
        const digit = isSet ? "1" : "0";

        if (interactive) {
          html +=
            `<button type="button" class="${classes}" data-row="${row}" data-bit="${bit}"` +
            ` aria-pressed="${isSet}" aria-label="Toggle bit ${bit} of ${row.toUpperCase()}"` +
            `${disabled ? " disabled" : ""}>${digit}</button>`;
        } else {
          html += `<span class="${classes}">${digit}</span>`;
        }
      }
      html += "</div>";
    }

    return html;
  }

  function renderBits() {
    const width = state.width;
    const realtime = state.mode === "realtime";
    const result = activeResult();

    for (const cls of ["w8", "w16", "w32", "w64"]) els.bitfield.classList.remove(cls);
    els.bitfield.classList.add("w" + width);

    els.ruler.innerHTML = rulerHTML(width);

    const idle = realtime
      ? state.realtime.a === "" && state.realtime.b === ""
      : result === null;

    els.bitfield.classList.toggle("is-idle", idle);
    els.rowA.hidden = !realtime;
    els.rowB.hidden = !realtime;
    els.separator.hidden = !realtime;

    let aVal = 0n;
    let bVal = 0n;
    let diff = null;
    let bUnused = false;

    if (realtime && !idle) {
      aVal = lowBits(parseNumberLoose(state.realtime.a) ?? 0n, width);
      bVal = lowBits(parseNumberLoose(state.realtime.b) ?? 0n, width);
      bUnused = state.realtime.op === "not";
      if (!bUnused) diff = aVal ^ bVal;
    }

    els.rowB.classList.toggle("is-unused", realtime && bUnused);

    if (realtime) {
      els.rowA.innerHTML = rowHTML("a", aVal, diff, true, false, width);
      els.rowB.innerHTML = rowHTML("b", bVal, bUnused ? null : diff, true, bUnused, width);
    }

    const rVal = result ? lowBits(result.value, width) : 0n;
    els.rowR.innerHTML = rowHTML("r", rVal, null, false, false, width);

    els.bitfieldNote.textContent = realtime
      ? idle
        ? "awaiting operands"
        : bUnused
          ? "B unused for NOT"
          : "click a bit to toggle"
      : idle
        ? "awaiting expression"
        : "result only";

    renderLedger(rVal, idle);
    renderStats({ aVal, bVal, rVal, diff, idle, realtime, bUnused });
  }

  function renderLedger(resultValue, idle) {
    const width = state.width;
    const byteCount = width / 8;
    let html = "";

    for (let byte = byteCount - 1; byte >= 0; byte--) {
      const shift = BigInt(byte * 8);
      const byteVal = idle ? 0n : (resultValue >> shift) & 0xffn;
      const hex = byteVal.toString(16).toUpperCase().padStart(2, "0");
      const bin = byteVal.toString(2).padStart(8, "0");
      const classes =
        "ledger-cell" +
        (byteVal === 0n ? " is-zero" : " is-active") +
        (idle ? " is-idle" : "");

      html +=
        `<div class="${classes}" title="byte ${byte} (bits ${byte * 8 + 7}..${byte * 8})">` +
        `<span class="ledger-idx">b${byte}</span>` +
        `<span class="ledger-val">${idle ? "··" : hex}</span>` +
        `<span class="ledger-bin">${idle ? "--------" : bin}</span>` +
        `</div>`;
    }

    els.ledgerCells.innerHTML = html;
    els.ledgerCells.style.setProperty("--bytes", String(byteCount));
    els.ledgerNote.textContent = idle
      ? "awaiting result"
      : state.mode === "realtime"
        ? `${OPS[state.realtime.op].name} bytes`
        : "expression bytes";
  }

  function setStat(el, value, empty) {
    el.textContent = empty ? "—" : String(value);
    el.closest(".stat-pair").classList.toggle("is-empty", empty);
  }

  function renderStats({ aVal, bVal, rVal, diff, idle, realtime, bUnused }) {
    const hasResult = !idle && activeResult() !== null;
    const hasOperands = realtime && !idle;

    setStat(els.pcA, popcount(aVal, state.width), !hasOperands);
    setStat(els.pcB, popcount(bVal, state.width), !hasOperands || bUnused);
    setStat(els.pcR, popcount(rVal, state.width), !hasResult);
    setStat(els.pcDiff, diff === null ? 0 : popcount(diff, state.width), diff === null);

    // Operand-only readouts make no sense in expression mode.
    els.pcA.closest(".stat-pair").hidden = !realtime;
    els.pcB.closest(".stat-pair").hidden = !realtime;
    els.pcDiff.closest(".stat-pair").hidden = !realtime;
    els.pcDiff.closest(".stat").hidden = !realtime;
  }

  function setReadout(el, text, html) {
    const cell = el.closest(".readout-cell");

    if (text === null) {
      el.textContent = "—";
      el.removeAttribute("data-copy");
      cell.classList.add("is-empty");
      cell.classList.remove("is-copyable");
      return;
    }

    if (html !== undefined && html !== null) el.innerHTML = html;
    else el.textContent = text;

    el.dataset.copy = text;
    cell.classList.remove("is-empty");
    cell.classList.add("is-copyable");
  }

  let flashTimer = null;

  function flashReadout() {
    const cell = els.outBinary.closest(".readout-cell");
    cell.classList.remove("flash");
    void cell.offsetWidth;
    cell.classList.add("flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => cell.classList.remove("flash"), 500);
  }

  function renderReadout() {
    const result = activeResult();
    const width = state.width;

    els.readoutMode.textContent =
      state.mode === "realtime"
        ? `${OPS[state.realtime.op].name} · ${width}-bit`
        : `Expression · ${width}-bit`;

    els.overflowBadge.hidden = !(state.mode === "realtime" && result && result.overflow);

    if (result) {
      const masked = lowBits(result.value, width);
      setReadout(els.outBinary, formatBinary(masked, width), binaryHTML(masked, width));
      setReadout(els.outHex, formatHex(masked, width));
      setReadout(els.outUnsigned, masked.toString());
      setReadout(els.outSigned, signedValue(masked, width).toString());
    } else {
      setReadout(els.outBinary, null);
      setReadout(els.outHex, null);
      setReadout(els.outUnsigned, null);
      setReadout(els.outSigned, null);
    }

    const key = result ? `${state.mode}:${width}:${result.value}` : null;
    if (key && state.lastReadoutKey && key !== state.lastReadoutKey) flashReadout();
    state.lastReadoutKey = key;
  }

  function renderExpressionUI() {
    const error = state.expression.error;
    els.exprError.textContent = error ? `! ${error}` : "";
    els.exprShell.classList.toggle("has-error", Boolean(error));
  }

  /** The spec band states the active width's arithmetic contract. */
  function renderSpec() {
    const width = state.width;
    const mask = maskFor(width);
    const min = -(1n << BigInt(width - 1));
    const max = (1n << BigInt(width - 1)) - 1n;

    els.specWidth.textContent = String(width);
    els.specMask.textContent = formatHex(mask, width);
    els.specUmax.textContent = mask.toString();
    els.specSigned.textContent = `${min} … ${max}`;
  }

  function renderAll() {
    renderRealtimeUI();
    renderExpressionUI();
    renderBits();
    renderReadout();
    renderSpec();
  }

  /* ---------------- actions ---------------- */

  function updateRealtime() {
    applyAutoWidth();
    state.realtimeResult = computeRealtime();
    renderAll();
  }

  function syncWidthButtons() {
    for (const btn of els.widthBtns) {
      const active = Number(btn.dataset.width) === state.width;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function syncModeButtons() {
    els.seg.dataset.active = state.mode;
    for (const btn of els.modeBtns) {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
  }

  /** Smallest supported width that still holds the value. */
  function widthForValue(value) {
    if (value <= 0xffn) return 8;
    if (value <= 0xffffn) return 16;
    if (value <= 0xffffffffn) return 32;
    return 64;
  }

  /**
   * Real-time sizes to the operands, not the result: the result is already
   * masked to the active width, so it can never ask for a wider one.
   * Expression mode has no operand pair, so it sizes to the evaluated value.
   */
  function desiredWidth() {
    if (state.mode === "expression") {
      const result = state.expression.result;
      return result ? widthForValue(result.value) : state.width;
    }

    const { a, b, op } = state.realtime;
    let largest = parseNumberLoose(a) ?? 0n;
    if (op !== "not") {
      const bv = parseNumberLoose(b) ?? 0n;
      if (bv > largest) largest = bv;
    }
    return widthForValue(largest);
  }

  function applyAutoWidth() {
    if (!state.autoWidth) return;
    const next = desiredWidth();
    if (next === state.width) return;
    state.width = next;
    syncWidthButtons();
  }

  function syncAutoButton() {
    els.autoBtn.classList.toggle("is-active", state.autoWidth);
    els.autoBtn.setAttribute("aria-pressed", String(state.autoWidth));
  }

  function setWidth(width) {
    if (![8, 16, 32, 64].includes(width)) return;
    state.width = width;
    state.autoWidth = false;
    syncWidthButtons();
    syncAutoButton();
    state.realtimeResult = computeRealtime();
    renderAll();
  }

  function setAutoWidth(on) {
    state.autoWidth = on;
    syncAutoButton();
    applyAutoWidth();
    state.realtimeResult = computeRealtime();
    renderAll();
  }

  function setMode(mode, focus = false) {
    if (mode !== "realtime" && mode !== "expression") return;
    state.mode = mode;
    syncModeButtons();

    els.realtimePanel.hidden = mode !== "realtime";
    els.expressionPanel.hidden = mode !== "expression";

    applyAutoWidth();
    if (mode === "realtime") state.realtimeResult = computeRealtime();

    renderAll();

    if (focus) {
      if (mode === "realtime") els.operandA.focus();
      else els.exprInput.focus();
    }
  }

  function setOp(op) {
    if (!OPS[op]) return;
    state.realtime.op = op;
    updateRealtime();
  }

  function cycleOperator(dir) {
    const index = OP_ORDER.indexOf(state.realtime.op);
    const next = (index + dir + OP_ORDER.length) % OP_ORDER.length;
    setOp(OP_ORDER[next]);
  }

  function toggleBit(row, bit) {
    if (state.mode !== "realtime") return;
    if (row !== "a" && row !== "b") return;
    if (row === "b" && state.realtime.op === "not") return;

    const mask = maskFor(state.width);
    const current = lowBits(parseNumberLoose(state.realtime[row]) ?? 0n, state.width);
    const next = (current ^ (1n << BigInt(bit))) & mask;

    // Operands are shown in decimal; the readout under each field keeps the hex.
    state.realtime[row] = next.toString();
    (row === "a" ? els.operandA : els.operandB).value = state.realtime[row];

    updateRealtime();
  }

  function evaluateExpression() {
    const source = state.expression.input;
    if (source.trim() === "") return;

    try {
      const value = evalExpression(source);
      state.expression.result = { value, overflow: false };
      state.expression.error = null;
    } catch (err) {
      state.expression.result = null;
      state.expression.error = err instanceof Error ? err.message : String(err);

      els.exprShell.classList.remove("has-error");
      void els.exprShell.offsetWidth;
    }

    applyAutoWidth();
    renderAll();
  }

  function clearExpression() {
    state.expression.input = "";
    state.expression.result = null;
    state.expression.error = null;
    els.exprInput.value = "";
    renderAll();
    els.exprInput.focus();
  }

  function insertAtCursor(text) {
    const input = els.exprInput;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const value = input.value;

    input.value = value.slice(0, start) + text + value.slice(end);
    state.expression.input = input.value;

    if (state.expression.error) {
      state.expression.error = null;
      renderExpressionUI();
    }

    input.focus();
    const caret = start + text.length;
    input.setSelectionRange(caret, caret);
  }

  function setHelp(open) {
    state.helpOpen = open;
    els.helpOverlay.hidden = !open;
    document.body.classList.toggle("help-open", open);

    if (open) els.helpClose.focus();
    else els.helpBtn.focus();
  }

  function isTypingTarget(target) {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      /* fall through to the legacy path */
    }

    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  /* ---------------- events ---------------- */

  for (const btn of els.modeBtns) {
    btn.addEventListener("click", () => setMode(btn.dataset.mode, true));
  }

  for (const btn of els.widthBtns) {
    btn.addEventListener("click", () => setWidth(Number(btn.dataset.width)));
  }

  els.autoBtn.addEventListener("click", () => setAutoWidth(!state.autoWidth));

  for (const btn of els.opBtns) {
    btn.addEventListener("click", () => setOp(btn.dataset.op));
  }

  els.operandA.addEventListener("input", () => {
    state.realtime.a = els.operandA.value;
    updateRealtime();
  });

  els.operandB.addEventListener("input", () => {
    state.realtime.b = els.operandB.value;
    updateRealtime();
  });

  for (const input of [els.operandA, els.operandB]) {
    input.addEventListener("blur", () => normalizeOperand(input));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        normalizeOperand(input);
      }
    });
  }

  els.exprInput.addEventListener("input", () => {
    state.expression.input = els.exprInput.value;
    if (state.expression.error) {
      state.expression.error = null;
      renderExpressionUI();
    }
  });

  els.exprInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      evaluateExpression();
    }
  });

  els.exprRun.addEventListener("click", evaluateExpression);

  for (const chip of els.chips) {
    chip.addEventListener("click", () => insertAtCursor(chip.dataset.insert));
  }

  els.bitfield.addEventListener("click", (e) => {
    const btn = e.target.closest("button.bit");
    if (!btn) return;
    toggleBit(btn.dataset.row, Number(btn.dataset.bit));
  });

  els.readoutGrid.addEventListener("click", async (e) => {
    const valueEl = e.target.closest("[data-copy]");
    if (!valueEl) return;

    const cell = valueEl.closest(".readout-cell");
    const ok = await copyText(valueEl.dataset.copy);
    if (!ok) return;

    cell.classList.add("is-copied");
    clearTimeout(cell._copyTimer);
    cell._copyTimer = setTimeout(() => cell.classList.remove("is-copied"), 1200);
  });

  window.addEventListener("resize", () => {
    fitInput(els.operandA);
    fitInput(els.operandB);
  });

  els.helpBtn.addEventListener("click", () => setHelp(!state.helpOpen));
  els.helpClose.addEventListener("click", () => setHelp(false));
  els.helpOverlay.addEventListener("click", (e) => {
    if (e.target === els.helpOverlay) setHelp(false);
  });

  document.addEventListener("keydown", (e) => {
    const fKey = { F1: 8, F2: 16, F3: 32, F4: 64 }[e.key];
    if (fKey) {
      e.preventDefault();
      setWidth(fKey);
      return;
    }

    if (state.helpOpen) {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        setHelp(false);
      }
      return;
    }

    const typing = isTypingTarget(e.target);

    if (e.key === "?" && !typing) {
      e.preventDefault();
      setHelp(true);
      return;
    }

    if (e.key === "Escape") {
      if (state.mode === "expression") {
        e.preventDefault();
        clearExpression();
      } else if (typing) {
        e.target.blur();
      }
      return;
    }

    if (typing) return;

    if (e.key === "m" || e.key === "M") {
      e.preventDefault();
      setMode(state.mode === "realtime" ? "expression" : "realtime", true);
      return;
    }

    if (["1", "2", "3", "4"].includes(e.key)) {
      e.preventDefault();
      setWidth([8, 16, 32, 64][Number(e.key) - 1]);
      return;
    }

    if (state.mode === "realtime" && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      cycleOperator(e.key === "ArrowDown" ? 1 : -1);
    }
  });

  /* ---------------- init ---------------- */

  syncWidthButtons();
  syncModeButtons();
  syncAutoButton();
  applyAutoWidth();
  state.realtimeResult = computeRealtime();
  renderAll();
})();
