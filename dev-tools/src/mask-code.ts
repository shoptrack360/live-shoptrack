/**
 * Replace comment and string literal bodies with spaces, preserving source
 * length and newline positions. The masked output lets callers run structural
 * regex (bracket-matching, key scans) without false-matching content inside
 * comments or strings.
 */

type State = 'code' | 'lineComment' | 'blockComment' | 'singleQuote' | 'doubleQuote' | 'template';

interface TemplateFrame {
  braceDepth: number;
}

export function maskCode(source: string): string {
  const out: string[] = new Array<string>(source.length);
  let state: State = 'code';
  const templateStack: TemplateFrame[] = [];
  let i: number = 0;

  while (i < source.length) {
    const ch: string = source[i]!;
    const next: string | undefined = source[i + 1];

    if (state === 'code') {
      if (ch === '/' && next === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        state = 'lineComment';
      } else if (ch === '/' && next === '*') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        state = 'blockComment';
      } else if (ch === "'") {
        out[i] = ' ';
        i += 1;
        state = 'singleQuote';
      } else if (ch === '"') {
        out[i] = ' ';
        i += 1;
        state = 'doubleQuote';
      } else if (ch === '`') {
        out[i] = ' ';
        i += 1;
        templateStack.push({ braceDepth: 0 });
        state = 'template';
      } else if (ch === '}' && templateStack.length > 0) {
        const frame: TemplateFrame = templateStack[templateStack.length - 1]!;
        if (frame.braceDepth === 0) {
          out[i] = ' ';
          i += 1;
          state = 'template';
        } else {
          frame.braceDepth -= 1;
          out[i] = ch;
          i += 1;
        }
      } else if (ch === '{' && templateStack.length > 0) {
        const frame: TemplateFrame = templateStack[templateStack.length - 1]!;
        frame.braceDepth += 1;
        out[i] = ch;
        i += 1;
      } else {
        out[i] = ch;
        i += 1;
      }
    } else if (state === 'lineComment') {
      if (ch === '\n') {
        out[i] = '\n';
        i += 1;
        state = 'code';
      } else {
        out[i] = ' ';
        i += 1;
      }
    } else if (state === 'blockComment') {
      if (ch === '*' && next === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        state = 'code';
      } else if (ch === '\n') {
        out[i] = '\n';
        i += 1;
      } else {
        out[i] = ' ';
        i += 1;
      }
    } else if (state === 'singleQuote') {
      if (ch === '\\') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
      } else if (ch === "'") {
        out[i] = ' ';
        i += 1;
        state = 'code';
      } else if (ch === '\n') {
        out[i] = '\n';
        i += 1;
      } else {
        out[i] = ' ';
        i += 1;
      }
    } else if (state === 'doubleQuote') {
      if (ch === '\\') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
      } else if (ch === '"') {
        out[i] = ' ';
        i += 1;
        state = 'code';
      } else if (ch === '\n') {
        out[i] = '\n';
        i += 1;
      } else {
        out[i] = ' ';
        i += 1;
      }
    } else if (state === 'template') {
      if (ch === '\\') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
      } else if (ch === '$' && next === '{') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        state = 'code';
      } else if (ch === '`') {
        out[i] = ' ';
        i += 1;
        templateStack.pop();
        state = templateStack.length > 0 ? 'template' : 'code';
      } else if (ch === '\n') {
        out[i] = '\n';
        i += 1;
      } else {
        out[i] = ' ';
        i += 1;
      }
    }
  }

  return out.join('');
}
