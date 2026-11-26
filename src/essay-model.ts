export const ESSAY_DIRECTORY = "notes/14-热点话题100个/参考范文篇/";

const START_HEADING = "一、范文展示";
const END_HEADING = "二、范文解读";

export interface SourceLineRange {
  /** Zero-based line number. */
  line: number;
  /** Start offset in the source string. */
  from: number;
  /** Content end offset, excluding CR/LF. */
  to: number;
  /** End offset after the complete newline sequence. */
  endWithEol: number;
  text: string;
}

export type EssayLineKind = "title" | "paragraph" | "blank";

export interface EssayLine extends SourceLineRange {
  kind: EssayLineKind;
  paragraphIndex: number | null;
  isParagraphStart: boolean;
  isRegionStart: boolean;
  isRegionEnd: boolean;
}

export interface EssayParagraph {
  index: number;
  startLine: number;
  endLine: number;
  from: number;
  to: number;
  text: string;
}

export interface EssayModel {
  startHeadingLine: number;
  endHeadingLine: number;
  startLine: number;
  endLine: number;
  title: {
    text: string;
    source: SourceLineRange;
  };
  paragraphs: EssayParagraph[];
  /** Every line from the title through the final paragraph, including blanks. */
  lines: EssayLine[];
}

interface Fence {
  marker: "`" | "~";
  length: number;
}

interface Heading {
  level: number;
  text: string;
}

export function isTargetEssayPath(path: string): boolean {
  if (!path.startsWith(ESSAY_DIRECTORY) || !path.endsWith(".md")) {
    return false;
  }

  const filename = path.slice(ESSAY_DIRECTORY.length);
  return filename.length > ".md".length && !filename.includes("/");
}

function splitSourceLines(markdown: string): SourceLineRange[] {
  if (markdown.length === 0) {
    return [{ line: 0, from: 0, to: 0, endWithEol: 0, text: "" }];
  }

  const lines: SourceLineRange[] = [];
  let from = 0;
  let line = 0;
  let endedWithNewline = false;

  while (from < markdown.length) {
    const newline = markdown.indexOf("\n", from);
    if (newline === -1) {
      lines.push({
        line,
        from,
        to: markdown.length,
        endWithEol: markdown.length,
        text: markdown.slice(from),
      });
      from = markdown.length;
      endedWithNewline = false;
      break;
    }

    const to = newline > from && markdown[newline - 1] === "\r" ? newline - 1 : newline;
    lines.push({
      line,
      from,
      to,
      endWithEol: newline + 1,
      text: markdown.slice(from, to),
    });
    from = newline + 1;
    line += 1;
    endedWithNewline = from === markdown.length;
  }

  if (endedWithNewline) {
    lines.push({ line, from, to: from, endWithEol: from, text: "" });
  }

  return lines;
}

function readHeading(text: string): Heading | null {
  const match = text.match(/^ {0,3}(#{1,6})[\t ]+(.+?)[\t ]*$/);
  if (!match) {
    return null;
  }

  const textWithoutClosingHashes = match[2].replace(/[\t ]+#+[\t ]*$/, "");
  return {
    level: match[1].length,
    text: textWithoutClosingHashes.trim(),
  };
}

function readFence(text: string): { marker: "`" | "~"; length: number; rest: string } | null {
  const match = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!match) {
    return null;
  }

  return {
    marker: match[1][0] as "`" | "~",
    length: match[1].length,
    rest: match[2],
  };
}

function findLinesOutsideFences(lines: SourceLineRange[]): boolean[] {
  const outside = new Array<boolean>(lines.length).fill(true);
  let fence: Fence | null = null;

  for (const line of lines) {
    const candidate = readFence(line.text);
    if (fence) {
      outside[line.line] = false;
      if (
        candidate &&
        candidate.marker === fence.marker &&
        candidate.length >= fence.length &&
        candidate.rest.trim() === ""
      ) {
        fence = null;
      }
      continue;
    }

    if (candidate) {
      outside[line.line] = false;
      fence = { marker: candidate.marker, length: candidate.length };
    }
  }

  return outside;
}

function isSupportedParagraphLine(text: string): boolean {
  if (/^ {4,}/.test(text)) {
    return false;
  }

  if (/^ {0,3}(?:>|[-+*][\t ]+|\d+[.)][\t ]+|<[A-Za-z/!]|\|)/.test(text)) {
    return false;
  }

  return !/^ {0,3}(?:(?:\*[\t ]*){3,}|(?:-[\t ]*){3,}|(?:_[\t ]*){3,})$/.test(text);
}

export function parseEssay(markdown: string): EssayModel | null {
  const sourceLines = splitSourceLines(markdown);
  const outsideFences = findLinesOutsideFences(sourceLines);
  const startCandidates: number[] = [];
  const endCandidates: number[] = [];

  for (const line of sourceLines) {
    if (!outsideFences[line.line]) {
      continue;
    }
    const heading = readHeading(line.text);
    if (heading?.level !== 2) {
      continue;
    }
    if (heading.text === START_HEADING) {
      startCandidates.push(line.line);
    } else if (heading.text === END_HEADING) {
      endCandidates.push(line.line);
    }
  }

  if (startCandidates.length !== 1 || endCandidates.length !== 1) {
    return null;
  }

  const startHeadingLine = startCandidates[0];
  const endHeadingLine = endCandidates[0];
  if (startHeadingLine >= endHeadingLine) {
    return null;
  }

  const innerLines = sourceLines.slice(startHeadingLine + 1, endHeadingLine);
  if (innerLines.some((line) => !outsideFences[line.line])) {
    return null;
  }

  const contentLines = innerLines.filter((line) => line.text.trim().length > 0);
  if (contentLines.length < 2) {
    return null;
  }

  const titleLine = contentLines[0];
  const titleHeading = readHeading(titleLine.text);
  if (!titleHeading || titleHeading.level !== 3 || !titleHeading.text) {
    return null;
  }

  const headingCount = contentLines.filter((line) => readHeading(line.text) !== null).length;
  if (headingCount !== 1) {
    return null;
  }

  if (contentLines.slice(1).some((line) => !isSupportedParagraphLine(line.text))) {
    return null;
  }

  const paragraphs: EssayParagraph[] = [];
  let current: SourceLineRange[] = [];
  const finishParagraph = () => {
    if (current.length === 0) {
      return;
    }
    const first = current[0];
    const last = current[current.length - 1];
    paragraphs.push({
      index: paragraphs.length,
      startLine: first.line,
      endLine: last.line,
      from: first.from,
      to: last.to,
      text: current.map((line) => line.text).join("\n"),
    });
    current = [];
  };

  for (const line of innerLines.filter((line) => line.line > titleLine.line)) {
    if (line.text.trim().length === 0) {
      finishParagraph();
    } else {
      current.push(line);
    }
  }
  finishParagraph();

  if (paragraphs.length === 0) {
    return null;
  }

  const lastParagraph = paragraphs[paragraphs.length - 1];
  const startLine = titleLine.line;
  const endLine = lastParagraph.endLine;
  const paragraphByLine = new Map<number, EssayParagraph>();
  for (const paragraph of paragraphs) {
    for (let line = paragraph.startLine; line <= paragraph.endLine; line += 1) {
      paragraphByLine.set(line, paragraph);
    }
  }

  const lines = sourceLines.slice(startLine, endLine + 1).map((line): EssayLine => {
    const paragraph = paragraphByLine.get(line.line) ?? null;
    return {
      ...line,
      kind: line.line === titleLine.line ? "title" : paragraph ? "paragraph" : "blank",
      paragraphIndex: paragraph?.index ?? null,
      isParagraphStart: paragraph?.startLine === line.line,
      isRegionStart: line.line === startLine,
      isRegionEnd: line.line === endLine,
    };
  });

  return {
    startHeadingLine,
    endHeadingLine,
    startLine,
    endLine,
    title: {
      text: titleHeading.text,
      source: { ...titleLine },
    },
    paragraphs,
    lines,
  };
}
