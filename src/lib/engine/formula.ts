/**
 * A tiny, safe evaluator for the Excel-style formulas of the reference workbooks (no eval, no dynamic code).
 * Supported: numbers, "text", [column] references, + - * / & = <> < > <= >=, parentheses and the functions
 * IF, AND, OR, N, COUNT, ABS, ROUND, IFERROR. Anything else is rejected at import time (the column then stays a plain input).
 */
export type Val = number | string;
export class FormulaError extends Error {}

type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string };
type Node =
  | { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 'ref'; v: string }
  | { k: 'un'; a: Node } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'fn'; name: string; args: Node[] };

const FUNCS = new Set(['IF', 'AND', 'OR', 'N', 'COUNT', 'ABS', 'ROUND', 'IFERROR']);

function tokenize(src: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= src.length) throw new FormulaError('unterminated string');
        if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; }
        s += src[j++];
      }
      out.push({ t: 'str', v: s }); i = j + 1; continue;
    }
    if (c === '[') { const j = src.indexOf(']', i); if (j < 0) throw new FormulaError('bad ref'); out.push({ t: 'ref', v: src.slice(i + 1, j) }); i = j + 1; continue; }
    const num = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (num) { out.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i));
    if (id) { out.push({ t: 'id', v: id[0].toUpperCase() }); i += id[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>') { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/&=<>(),'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new FormulaError(`unexpected "${c}"`);
  }
  return out;
}

export function parseFormula(src: string): Node {
  const toks = tokenize(src); let p = 0;
  const peek = () => toks[p]; const eat = () => toks[p++];
  const isOp = (v: string) => peek()?.t === 'op' && (peek() as { v: string }).v === v;
  const expect = (v: string) => { if (!isOp(v)) throw new FormulaError(`expected ${v}`); p++; };
  const cmp = (): Node => {
    let a = concat();
    while (peek()?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes((peek() as { v: string }).v)) { const op = (eat() as { v: string }).v; a = { k: 'bin', op, a, b: concat() }; }
    return a;
  };
  const concat = (): Node => { let a = add(); while (isOp('&')) { p++; a = { k: 'bin', op: '&', a, b: add() }; } return a; };
  const add = (): Node => { let a = mul(); while (isOp('+') || isOp('-')) { const op = (eat() as { v: string }).v; a = { k: 'bin', op, a, b: mul() }; } return a; };
  const mul = (): Node => { let a = unary(); while (isOp('*') || isOp('/')) { const op = (eat() as { v: string }).v; a = { k: 'bin', op, a, b: unary() }; } return a; };
  const unary = (): Node => { if (isOp('-')) { p++; return { k: 'un', a: unary() }; } return atom(); };
  const atom = (): Node => {
    const t = eat();
    if (!t) throw new FormulaError('unexpected end');
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'ref') return { k: 'ref', v: t.v };
    if (t.t === 'id') {
      if (!FUNCS.has(t.v)) throw new FormulaError(`unsupported function ${t.v}`);
      expect('('); const args: Node[] = [];
      if (!isOp(')')) { args.push(cmp()); while (isOp(',')) { p++; args.push(cmp()); } }
      expect(')'); return { k: 'fn', name: t.v, args };
    }
    if (t.v === '(') { const n = cmp(); expect(')'); return n; }
    throw new FormulaError(`unexpected ${t.v}`);
  };
  const n = cmp();
  if (p < toks.length) throw new FormulaError('trailing input');
  return n;
}

export function refsOf(n: Node): string[] {
  switch (n.k) {
    case 'ref': return [n.v];
    case 'un': return refsOf(n.a);
    case 'bin': return [...refsOf(n.a), ...refsOf(n.b)];
    case 'fn': return n.args.flatMap(refsOf);
    default: return [];
  }
}

const num = (v: Val): number => { if (typeof v === 'number') return v; if (v === '') throw new FormulaError('#VALUE!'); throw new FormulaError('#VALUE!'); };
const truthy = (v: Val) => (typeof v === 'number' ? v !== 0 : v !== '');

export function evalNode(n: Node, get: (ref: string) => Val): Val {
  switch (n.k) {
    case 'num': case 'str': return n.v;
    case 'ref': return get(n.v);
    case 'un': return -num(evalNode(n.a, get));
    case 'bin': {
      const a = evalNode(n.a, get), b = evalNode(n.b, get);
      switch (n.op) {
        case '+': return num(a) + num(b);
        case '-': return num(a) - num(b);
        case '*': return num(a) * num(b);
        case '/': { const d = num(b); if (d === 0) throw new FormulaError('#DIV/0!'); return num(a) / d; }
        case '&': return `${a}${b}`;
        default: {
          const sa = typeof a === 'string' ? a.toLowerCase() : a, sb = typeof b === 'string' ? b.toLowerCase() : b;
          if (n.op === '=') return sa === sb ? 1 : 0;
          if (n.op === '<>') return sa !== sb ? 1 : 0;
          if (typeof sa !== typeof sb) throw new FormulaError('#VALUE!');
          const x = sa as number & string, y = sb as number & string;
          return (n.op === '<' ? x < y : n.op === '>' ? x > y : n.op === '<=' ? x <= y : x >= y) ? 1 : 0;
        }
      }
    }
    case 'fn': {
      const a = n.args;
      switch (n.name) {
        case 'IF': return truthy(evalNode(a[0], get)) ? (a[1] ? evalNode(a[1], get) : 1) : (a[2] ? evalNode(a[2], get) : 0);
        case 'AND': return a.every((x) => truthy(evalNode(x, get))) ? 1 : 0;
        case 'OR': return a.some((x) => truthy(evalNode(x, get))) ? 1 : 0;
        case 'N': { const v = evalNode(a[0], get); return typeof v === 'number' ? v : 0; }
        case 'COUNT': return a.filter((x) => typeof evalNode(x, get) === 'number').length;
        case 'ABS': return Math.abs(num(evalNode(a[0], get)));
        case 'ROUND': { const f = 10 ** num(evalNode(a[1] ?? { k: 'num', v: 0 }, get)); return Math.round(num(evalNode(a[0], get)) * f) / f; }
        case 'IFERROR': try { return evalNode(a[0], get); } catch (e) { if (e instanceof FormulaError) return evalNode(a[1], get); throw e; }
      }
    }
  }
  throw new FormulaError('bad node');
}

/** Evaluate a formula string; any error (#DIV/0!, #VALUE!) yields an empty result. */
export function evaluate(formula: string, get: (ref: string) => Val): Val {
  try { return evalNode(parseFormula(formula), get); } catch (e) { if (e instanceof FormulaError) return ''; throw e; }
}
