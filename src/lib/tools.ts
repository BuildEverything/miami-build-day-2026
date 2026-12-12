import type { ToolResult } from './contracts.ts';

export interface Tool<Input, Result> {
  execute(input: Input): Result;
}

export const wordCount: Tool<{ text: string }, ToolResult> = {
  execute({ text }) {
    return { name: 'word_count', result: { words: text.match(/\S+/gu)?.length ?? 0 } };
  },
};
