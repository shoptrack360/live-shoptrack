import { describe, expect, it } from 'vitest';
import { maskCode } from '../mask-code';

describe('maskCode', () => {
  it('preserves code characters that are not inside comments or strings', () => {
    const source: string = 'const x = 1 + 2;';
    expect(maskCode(source)).toBe(source);
  });

  it('preserves source length', () => {
    const source: string = `const x = 'hello'; // comment\nconst y = "world"; /* block */`;
    expect(maskCode(source)).toHaveLength(source.length);
  });

  it('preserves newline positions', () => {
    const source: string = `// comment\ncode\n/* block\ncomment */\nmore`;
    const masked: string = maskCode(source);
    const sourceNewlines: number[] = [...source].reduce(
      (acc: number[], ch: string, i: number) => { if (ch === '\n') acc.push(i); return acc; },
      [] as number[],
    );
    const maskedNewlines: number[] = [...masked].reduce(
      (acc: number[], ch: string, i: number) => { if (ch === '\n') acc.push(i); return acc; },
      [] as number[],
    );
    expect(maskedNewlines).toEqual(sourceNewlines);
  });

  it('replaces line comment body with spaces', () => {
    const source: string = 'const x = 1; // todo: fix';
    const masked: string = maskCode(source);
    expect(masked).toBe('const x = 1;             ');
    expect(masked).toHaveLength(source.length);
  });

  it('replaces block comment body with spaces, preserving newlines', () => {
    const source: string = '/* multi\nline */ code';
    const masked: string = maskCode(source);
    expect(masked).toBe('        \n        code');
  });

  it('replaces single-quoted string with spaces (including quotes)', () => {
    const source: string = "const x = 'hello';";
    const masked: string = maskCode(source);
    expect(masked).toBe('const x =        ;');
  });

  it('replaces double-quoted string with spaces (including quotes)', () => {
    const source: string = 'const x = "world";';
    const masked: string = maskCode(source);
    expect(masked).toBe('const x =        ;');
  });

  it('replaces template literal body with spaces (including backticks)', () => {
    const source: string = 'const x = `hello`;';
    const masked: string = maskCode(source);
    expect(masked).toBe('const x =        ;');
  });

  it('handles escaped quotes inside single-quoted strings', () => {
    const source: string = "const x = 'it\\'s';";
    const masked: string = maskCode(source);
    expect(masked).toBe('const x =        ;');
    expect(masked).toHaveLength(source.length);
  });

  it('handles escaped quotes inside double-quoted strings', () => {
    const source: string = 'const x = "say \\"hi\\"";';
    const masked: string = maskCode(source);
    expect(masked).toHaveLength(source.length);
    expect(masked.indexOf('"')).toBe(-1);
  });

  it('does not treat // inside a string as a line comment', () => {
    const source: string = "const url = 'http://example.com'; const y = 1;";
    const masked: string = maskCode(source);
    expect(masked).toContain('const y = 1;');
  });

  it('does not treat /* inside a string as a block comment', () => {
    const source: string = "const x = '/* not a comment */'; const y = 2;";
    const masked: string = maskCode(source);
    expect(masked).toContain('const y = 2;');
  });

  it('handles template literals with substitutions', () => {
    const source: string = 'const x = `hello ${name}`;';
    const masked: string = maskCode(source);
    expect(masked).toContain('name');
    expect(masked).toHaveLength(source.length);
  });

  it('handles nested template literals inside substitutions', () => {
    const source: string = 'const x = `a${`inner`}b`;';
    const masked: string = maskCode(source);
    expect(masked).toHaveLength(source.length);
  });

  it('handles braces inside template substitutions', () => {
    const source: string = 'const x = `${obj.fn({ a: 1 })}`;';
    const masked: string = maskCode(source);
    expect(masked).toContain('obj.fn');
    expect(masked).toContain('a: 1');
    expect(masked).toHaveLength(source.length);
  });

  it('masks path: inside a block comment so it does not match route scanning', () => {
    const source: string = "/* { path: '/ghost' } */ const routes = [{ path: '/real' }];";
    const masked: string = maskCode(source);
    const pathMatches: RegExpMatchArray | null = masked.match(/path/g);
    expect(pathMatches).toHaveLength(1);
  });

  it('masks path: inside a string so it does not match route scanning', () => {
    const source: string = `const label = "path: '/ghost'"; const routes = [{ path: '/real' }];`;
    const masked: string = maskCode(source);
    const pathMatches: RegExpMatchArray | null = masked.match(/path/g);
    expect(pathMatches).toHaveLength(1);
  });

  it('does not truncate a line containing // inside a string', () => {
    const source: string = "{ path: '/a', label: 'http://x' }";
    const masked: string = maskCode(source);
    expect(masked).toContain('path');
    expect(masked).toContain('}');
    expect(masked).toHaveLength(source.length);
  });

  it('handles empty strings', () => {
    expect(maskCode("''")).toBe('  ');
    expect(maskCode('""')).toBe('  ');
    expect(maskCode('``')).toBe('  ');
  });

  it('handles empty source', () => {
    expect(maskCode('')).toBe('');
  });
});
