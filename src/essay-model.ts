import {
  compileHeadingRegex,
  DEFAULT_ESSAY_RULE,
  ESSAY_DIRECTORY,
  normalizeRuleDirectory,
  type EssayFormatterSettings,
  type EssayRule,
} from "./settings";

export { ESSAY_DIRECTORY };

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

export type EssayBoundaryKind = "headings" | "markers";

export interface EssayModel {
  boundaryKind: EssayBoundaryKind;
  startBoundaryLine: number;
  endBoundaryLine: number;
  startHeading: string | null;
  startLine: number;
  endLine: number;
  title: {
    text: string;
    source: SourceLineRange;
  } | null;
  paragraphs: EssayParagraph[];
  /** Every line from the optional title or first paragraph through the final paragraph. */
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

interface ParsedSource {
  lines: SourceLineRange[];
  outsideFences: boolean[];
}

type HeadingRule = Pick<EssayRule, "startHeading" | "endHeading"> &
  Partial<Pick<EssayRule, "matchMode">>;

export function matchesEssayRulePath(path: string, rule: Pick<EssayRule, "directory">): boolean {
  const directory = normalizeRuleDirectory(rule.directory);
  if (!directory || path.startsWith("/") || !path.endsWith(".md")) {
    return false;
  }

  const prefix = `${directory}/`;
  if (!path.startsWith(prefix)) {
    return false;
  }

  const filename = path.slice(prefix.length);
  return filename.length > ".md".length && !filename.includes("/");
}

export function isTargetEssayPath(path: string): boolean {
  return matchesEssayRulePath(path, DEFAULT_ESSAY_RULE);
}

export function getMatchingEssayRules(path: string, rules: EssayRule[]): EssayRule[] {
  return rules.filter((rule) => rule.enabled && matchesEssayRulePath(path, rule));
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

function readEssayMarker(text: string): "start" | "end" | null {
  const match = text.match(/^ {0,3}<!-- essay-formatter (start|end) -->[\t ]*$/);
  return match ? (match[1] as "start" | "end") : null;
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

function parseSource(markdown: string): ParsedSource {
  const lines = splitSourceLines(markdown);
  return { lines, outsideFences: findLinesOutsideFences(lines) };
}

function parseRegion(
  source: ParsedSource,
  startBoundaryLine: number,
  endBoundaryLine: number,
  boundaryKind: EssayBoundaryKind,
  startHeading: string | null,
): EssayModel | null {
  if (startBoundaryLine >= endBoundaryLine) {
    return null;
  }

  const allInnerLines = source.lines.slice(startBoundaryLine + 1, endBoundaryLine);
  if (allInnerLines.some((line) => !source.outsideFences[line.line])) {
    return null;
  }

  // When marker recognition is disabled, existing heading rules can still format
  // a marked note without treating the invisible HTML comments as paragraphs.
  const innerLines = allInnerLines.filter(
    (line) => boundaryKind === "markers" || readEssayMarker(line.text) === null,
  );
  const contentLines = innerLines.filter((line) => line.text.trim().length > 0);
  if (contentLines.length === 0) {
    return null;
  }

  const firstContentLine = contentLines[0];
  const firstHeading = readHeading(firstContentLine.text);
  const titleHeading = firstHeading?.level === 3 && firstHeading.text ? firstHeading : null;
  const titleLine = titleHeading ? firstContentLine : null;
  const paragraphContentLines = titleLine ? contentLines.slice(1) : contentLines;
  if (paragraphContentLines.length === 0) {
    return null;
  }

  const headingCount = contentLines.filter((line) => readHeading(line.text) !== null).length;
  if (headingCount !== (titleLine ? 1 : 0)) {
    return null;
  }

  if (paragraphContentLines.some((line) => !isSupportedParagraphLine(line.text))) {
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

  for (const line of innerLines.filter((line) => !titleLine || line.line > titleLine.line)) {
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
  const startLine = titleLine?.line ?? paragraphs[0].startLine;
  const endLine = lastParagraph.endLine;
  const paragraphByLine = new Map<number, EssayParagraph>();
  for (const paragraph of paragraphs) {
    for (let line = paragraph.startLine; line <= paragraph.endLine; line += 1) {
      paragraphByLine.set(line, paragraph);
    }
  }

  const lines = source.lines.slice(startLine, endLine + 1).map((line): EssayLine => {
    const paragraph = paragraphByLine.get(line.line) ?? null;
    return {
      ...line,
      kind: line.line === titleLine?.line ? "title" : paragraph ? "paragraph" : "blank",
      paragraphIndex: paragraph?.index ?? null,
      isParagraphStart: paragraph?.startLine === line.line,
      isRegionStart: line.line === startLine,
      isRegionEnd: line.line === endLine,
    };
  });

  return {
    boundaryKind,
    startBoundaryLine,
    endBoundaryLine,
    startHeading,
    startLine,
    endLine,
    title: titleLine && titleHeading
      ? {
          text: titleHeading.text,
          source: { ...titleLine },
        }
      : null,
    paragraphs,
    lines,
  };
}

function parseHeadingEssay(source: ParsedSource, rule: HeadingRule): EssayModel | null {
  const regexMode = rule.matchMode === "regex";
  const startRegex = regexMode ? compileHeadingRegex(rule.startHeading) : null;
  const endRegex = regexMode ? compileHeadingRegex(rule.endHeading) : null;
  if (regexMode && (!startRegex || !endRegex)) {
    return null;
  }

  const startCandidates: number[] = [];
  const endCandidates: number[] = [];

  for (const line of source.lines) {
    if (!source.outsideFences[line.line]) {
      continue;
    }
    const heading = readHeading(line.text);
    if (heading?.level !== 2) {
      continue;
    }

    const isStart = startRegex ? startRegex.test(heading.text) : heading.text === rule.startHeading;
    const isEnd = endRegex ? endRegex.test(heading.text) : heading.text === rule.endHeading;
    if (isStart) {
      startCandidates.push(line.line);
    }
    if (isEnd) {
      endCandidates.push(line.line);
    }
  }

  if (startCandidates.length !== 1 || endCandidates.length !== 1) {
    return null;
  }

  const actualStartHeading = readHeading(source.lines[startCandidates[0]].text)?.text;
  if (!actualStartHeading) {
    return null;
  }

  return parseRegion(
    source,
    startCandidates[0],
    endCandidates[0],
    "headings",
    actualStartHeading,
  );
}

export function parseEssay(
  markdown: string,
  rule: HeadingRule = DEFAULT_ESSAY_RULE,
): EssayModel | null {
  return parseHeadingEssay(parseSource(markdown), rule);
}

export function resolveEssay(
  markdown: string,
  sourcePath: string,
  settings: Pick<EssayFormatterSettings, "explicitMarkersEnabled" | "rules">,
): EssayModel | null {
  const source = parseSource(markdown);

  if (settings.explicitMarkersEnabled) {
    const startCandidates: number[] = [];
    const endCandidates: number[] = [];
    for (const line of source.lines) {
      if (!source.outsideFences[line.line]) {
        continue;
      }
      const marker = readEssayMarker(line.text);
      if (marker === "start") {
        startCandidates.push(line.line);
      } else if (marker === "end") {
        endCandidates.push(line.line);
      }
    }

    if (startCandidates.length > 0 || endCandidates.length > 0) {
      if (startCandidates.length !== 1 || endCandidates.length !== 1) {
        return null;
      }
      return parseRegion(source, startCandidates[0], endCandidates[0], "markers", null);
    }
  }

  for (const rule of getMatchingEssayRules(sourcePath, settings.rules)) {
    const model = parseHeadingEssay(source, rule);
    if (model) {
      return model;
    }
  }

  return null;
}
