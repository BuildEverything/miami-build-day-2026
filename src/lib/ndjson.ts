export const MAX_LINE_BYTES = 16 * 1024;
export const MAX_STREAM_BYTES = 256 * 1024;

export function parseUnique(line: string): unknown {
  const value: unknown = JSON.parse(line);
  const tokens = line.match(/"(?:\\.|[^"\\])*"|[{}[\]:,]/g) ?? [];
  const scopes: (Set<string> | null)[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === '{') scopes.push(new Set());
    else if (token === '[') scopes.push(null);
    else if (token === '}' || token === ']') scopes.pop();
    else if (token.startsWith('"') && tokens[index + 1] === ':') {
      const keys = scopes[scopes.length - 1], key = JSON.parse(token) as string;
      if (!keys || keys.has(key)) throw Error('duplicate_key');
      keys.add(key);
    }
  }
  return value;
}

export function lineSplitter(maxLine = MAX_LINE_BYTES, maxTotal = MAX_STREAM_BYTES) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let held: Uint8Array[] = [], heldBytes = 0, total = 0;
  const take = (last: Uint8Array) => {
    const bytes = new Uint8Array(heldBytes + last.length);
    let offset = 0;
    for (const piece of [...held, last]) { bytes.set(piece, offset); offset += piece.length; }
    held = []; heldBytes = 0;
    return decoder.decode(bytes);
  };
  return {
    push(chunk: Uint8Array): string[] {
      total += chunk.length;
      if (total > maxTotal) throw Error('stream_too_large');
      const lines: string[] = [];
      let start = 0;
      for (let at = chunk.indexOf(10); at !== -1; at = chunk.indexOf(10, start)) {
        const piece = chunk.subarray(start, at);
        if (heldBytes + piece.length > maxLine) throw Error('line_too_large');
        const line = take(piece);
        if (line.trim()) lines.push(line);
        start = at + 1;
      }
      const rest = chunk.subarray(start);
      if (heldBytes + rest.length > maxLine) throw Error('line_too_large');
      if (rest.length) { held.push(rest.slice()); heldBytes += rest.length; }
      return lines;
    },
    end(): void { if (heldBytes) throw Error('unended_line'); },
  };
}
