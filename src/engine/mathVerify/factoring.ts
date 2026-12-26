import { constantValue, degree, isConstant, variablesOf, type Polynomial } from './polynomial';
import { evaluate, type Node } from './parser';
import { gcd, isInteger, isPerfectSquare, type Rational } from './rational';
import type { Arithmetic } from './polynomial';

export type FactorClass = 'irreducible' | 'reducible' | 'undecided';

export function classify(base: Polynomial): FactorClass {
  if (isConstant(base)) return 'undecided';
  const coefficients = [...base.values()].map((t) => t.coefficient);
  if (!coefficients.every(isInteger)) return 'undecided';

  const content = coefficients.reduce((g, c) => gcd(g, c.n), 0n);
  if (content > 1n) return 'reducible';

  const total = degree(base);
  if (total === 1) return 'irreducible';

  const names = variablesOf(base);
  const [name] = names;
  if (total === 2 && names.length === 1 && name !== undefined) {
    const at = (key: string): Rational | undefined => base.get(key)?.coefficient;
    const a = at(`${name}2`)?.n ?? 0n;
    const b = at(`${name}1`)?.n ?? 0n;
    const c = constantValue(base).n;
    return isPerfectSquare(b * b - 4n * a * c) ? 'reducible' : 'irreducible';
  }
  return 'undecided';
}

function withoutSign(node: Node): Node {
  return node.kind === 'negate' ? withoutSign(node.operand) : node;
}

function operands(node: Node): (Node | undefined)[] {
  const bare = withoutSign(node);
  if (bare.kind !== 'product') return [bare];
  if (bare.factors.some((f) => f.divide)) return [undefined];
  return bare.factors.flatMap((f) => operands(f.node));
}

function expand(operand: Node | undefined): (Node | undefined)[] {
  return operand?.kind === 'power' ? operands(operand.base).flatMap(expand) : [operand];
}

export function classifyFactors(option: Node, arithmetic: Arithmetic): FactorClass[] {
  const [first, ...rest] = operands(option);
  const factors = first?.kind === 'number' ? rest : [first, ...rest];
  return factors
    .flatMap(expand)
    .map((factor) => (factor === undefined ? 'undecided' : classify(evaluate(factor, arithmetic))));
}
