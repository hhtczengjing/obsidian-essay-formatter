import type { EssayModel } from "./essay-model";

export interface ReadingSectionSnapshot {
  text: string;
  lineStart: number;
  lineEnd: number;
}

type BlockKind = "title" | "paragraph";

interface ExpectedBlock {
  kind: BlockKind;
  line: number;
  text: string;
  paragraphIndex: number | null;
}

interface RenderedBlock {
  host: HTMLElement;
  node: HTMLElement;
  kind: "h2" | "h3" | "p" | "other";
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function markdownToPlainText(text: string): string {
  return normalizeText(
    text
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1")
      .replace(/\[\[([^\]]+)\]\]/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/(\*\*|__)(.*?)\1/g, "$2")
      .replace(/([*_~`])(.*?)\1/g, "$2")
      .replace(/<[^>]+>/g, ""),
  );
}

function blockKind(node: HTMLElement): RenderedBlock["kind"] {
  if (node.tagName === "H2") return "h2";
  if (node.tagName === "H3") return "h3";
  if (node.tagName === "P") return "p";
  return "other";
}

function collectTopLevelBlocks(el: HTMLElement): RenderedBlock[] {
  const blocks: RenderedBlock[] = [];
  const semanticSelector = "h1, h2, h3, h4, h5, h6, p";

  for (const child of Array.from(el.children)) {
    if (!(child instanceof HTMLElement)) {
      continue;
    }

    const isWrapper = ["DIV", "SPAN"].includes(child.tagName);
    const directChild = isWrapper
      ? Array.from(child.children).find(
          (candidate): candidate is HTMLElement =>
            candidate instanceof HTMLElement && candidate.matches(semanticSelector),
        )
      : undefined;
    const node = child.matches(semanticSelector) ? child : (directChild ?? null);

    if (node) {
      blocks.push({ host: child, node, kind: blockKind(node) });
      continue;
    }

    if (
      child.children.length > 0 ||
      normalizeText(child.textContent ?? "") ||
      !isWrapper
    ) {
      blocks.push({ host: child, node: child, kind: "other" });
    }
  }

  return blocks;
}

function expectedBlocksForSection(model: EssayModel, section: ReadingSectionSnapshot): ExpectedBlock[] {
  const sectionLines = section.text.split(/\r?\n/).map((line) => line.replace(/\r$/, ""));
  const hasExactSourceLine = (line: number, text: string) => {
    if (line < section.lineStart || line > section.lineEnd) {
      return false;
    }
    // Obsidian 1.15 provides the whole document in section.text, while older
    // renderers provide only the current section. Accept both forms.
    if (line >= 0 && line < sectionLines.length && sectionLines[line] === text) {
      return true;
    }
    const relativeLine = line - section.lineStart;
    return relativeLine >= 0 && relativeLine < sectionLines.length && sectionLines[relativeLine] === text;
  };

  const expected: ExpectedBlock[] = [];
  if (model.title && hasExactSourceLine(model.title.source.line, model.title.source.text)) {
    expected.push({
      kind: "title",
      line: model.title.source.line,
      text: model.title.text,
      paragraphIndex: null,
    });
  }

  for (const paragraph of model.paragraphs) {
    const sourceLines = model.lines.filter(
      (line) => line.kind === "paragraph" && line.paragraphIndex === paragraph.index,
    );
    if (
      sourceLines.length > 0 &&
      sourceLines.every((line) => hasExactSourceLine(line.line, line.text))
    ) {
      expected.push({
        kind: "paragraph",
        line: paragraph.startLine,
        text: paragraph.text,
        paragraphIndex: paragraph.index,
      });
    }
  }

  return expected.sort((left, right) => left.line - right.line);
}

function matchesExpectedBlock(candidate: RenderedBlock, expected: ExpectedBlock): boolean {
  const expectedKind = expected.kind === "title" ? "h3" : "p";
  return (
    candidate.kind === expectedKind &&
    normalizeText(candidate.node.textContent ?? "") === markdownToPlainText(expected.text)
  );
}

function markerCandidates(
  blocks: RenderedBlock[],
  expected: ExpectedBlock[],
): RenderedBlock[] | null {
  const matchingStarts: number[] = [];
  for (let start = 0; start + expected.length <= blocks.length; start += 1) {
    if (expected.every((expectedBlock, index) => matchesExpectedBlock(blocks[start + index], expectedBlock))) {
      matchingStarts.push(start);
    }
  }

  return matchingStarts.length === 1
    ? blocks.slice(matchingStarts[0], matchingStarts[0] + expected.length)
    : null;
}

function headingCandidates(
  blocks: RenderedBlock[],
  expected: ExpectedBlock[],
  model: EssayModel,
): RenderedBlock[] | null {
  let candidates: RenderedBlock[];

  if (expected[0].kind === "title") {
    if (!model.title) {
      return null;
    }
    const titleIndexes = blocks
      .map((block, index) => ({ block, index }))
      .filter(
        ({ block }) =>
          block.kind === "h3" && normalizeText(block.node.textContent ?? "") === model.title?.text,
      )
      .map(({ index }) => index);
    if (titleIndexes.length !== 1) {
      return null;
    }

    const titleIndex = titleIndexes[0];
    candidates = [];
    for (let index = titleIndex; index < blocks.length; index += 1) {
      if (blocks[index].kind === "h2") {
        break;
      }
      candidates.push(blocks[index]);
    }
  } else {
    const startIndexes = model.startHeading
      ? blocks
          .map((block, index) => ({ block, index }))
          .filter(
            ({ block }) =>
              block.kind === "h2" &&
              normalizeText(block.node.textContent ?? "") === model.startHeading,
          )
          .map(({ index }) => index)
      : [];

    if (startIndexes.length === 1) {
      candidates = [];
      for (let index = startIndexes[0] + 1; index < blocks.length; index += 1) {
        if (blocks[index].kind === "h2") {
          break;
        }
        candidates.push(blocks[index]);
      }
    } else {
      candidates = blocks.filter((block) => block.kind !== "h2");
    }
  }

  return candidates.length === expected.length &&
    expected.every((expectedBlock, index) => matchesExpectedBlock(candidates[index], expectedBlock))
    ? candidates
    : null;
}

/**
 * Adds classes only after the rendered blocks match the parsed source exactly.
 * It never creates, moves, removes or rewrites a DOM node.
 */
export function decorateReadingSection(
  el: HTMLElement,
  model: EssayModel,
  section: ReadingSectionSnapshot,
): boolean {
  const expected = expectedBlocksForSection(model, section);
  if (expected.length === 0) {
    return false;
  }

  const blocks = collectTopLevelBlocks(el);
  const candidates = model.boundaryKind === "markers"
    ? markerCandidates(blocks, expected)
    : headingCandidates(blocks, expected, model);
  if (!candidates) {
    return false;
  }

  expected.forEach((expectedBlock, index) => {
    const { host, node } = candidates[index];
    host.classList.add("oe-essay-host");
    node.classList.add("oe-essay-block");
    node.classList.add(expectedBlock.kind === "title" ? "oe-essay-title" : "oe-essay-paragraph");

    if (expectedBlock.line === model.startLine) {
      node.classList.add("oe-essay-first");
    }
    if (
      expectedBlock.paragraphIndex !== null &&
      expectedBlock.paragraphIndex === model.paragraphs.length - 1
    ) {
      node.classList.add("oe-essay-last");
    }
  });

  return true;
}
