import { describe, expect, it } from 'vitest';
import { maskCode } from '../mask-code';

describe('maskCode', () => {
  it('masks a line comment', () => {
    expect(maskCode('x // y')).toBe('x     ');
  });

  it('masks a block comment', () => {
    expect(maskCode('/* z */')).toBe('       ');
  });

  it('masks string body and preserves length', () => {
    const input: string = 'a = "hello"';
    const result: string = maskCode(input);
    expect(result.length).toBe(input.length);
    expect(result).toBe('a =        ');
  });

  it('handles nested template with ${}', () => {
    const input: string = '`a${x}b`';
    const result: string = maskCode(input);
    expect(result.length).toBe(input.length);
    expect(result[4]).toBe('x');
  });

  it('does not treat // inside a string as a comment', () => {
    const input: string = '"http://x"';
    const result: string = maskCode(input);
    expect(result).toBe('          ');
    expect(result.length).toBe(input.length);
  });
});
