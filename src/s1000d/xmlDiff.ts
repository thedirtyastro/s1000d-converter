import { diffLines } from 'diff';

export interface DiffHunk {
  type: 'added' | 'removed' | 'unchanged';
  value: string;
  oldLineStart: number;
  newLineStart: number;
  lineCount: number;
}

export function computeXmlDiff(oldXml: string, newXml: string): {
  hunks: DiffHunk[];
  addedLines: number;
  removedLines: number;
} {
  const parts = diffLines(oldXml || '', newXml || '');
  const hunks: DiffHunk[] = [];
  let oldLine = 1;
  let newLine = 1;
  let addedLines = 0;
  let removedLines = 0;

  for (const part of parts) {
    const lines = part.value.split('\n');
    const count = part.value.endsWith('\n') ? lines.length - 1 : lines.length;

    if (part.added) {
      hunks.push({
        type: 'added',
        value: part.value,
        oldLineStart: oldLine,
        newLineStart: newLine,
        lineCount: count,
      });
      newLine += count;
      addedLines += count;
    } else if (part.removed) {
      hunks.push({
        type: 'removed',
        value: part.value,
        oldLineStart: oldLine,
        newLineStart: newLine,
        lineCount: count,
      });
      oldLine += count;
      removedLines += count;
    } else {
      hunks.push({
        type: 'unchanged',
        value: part.value,
        oldLineStart: oldLine,
        newLineStart: newLine,
        lineCount: count,
      });
      oldLine += count;
      newLine += count;
    }
  }

  return { hunks, addedLines, removedLines };
}
