import { describe, expect, it } from "vitest";
import {
  isTargetEssayPath,
  matchesEssayRulePath,
  parseEssay,
  resolveEssay,
  type EssayModel,
} from "../src/essay-model";
import { createEssayRule, DEFAULT_ESSAY_RULE, type EssayRule } from "../src/settings";

const SAMPLE = [
  "---",
  "tags: [范文]",
  "---",
  "",
  "# 热点1｜网格治理",
  "",
  "## 一、范文展示",
  "",
  "### 小网格要兜住大民生",
  "",
  "第一段。",
  "",
  "第二段。",
  "",
  "## 二、范文解读",
  "",
  "解读内容。",
].join("\n");

const LEGACY_PATH = "notes/14-热点话题100个/参考范文篇/热点001-网格治理.md";

function validModel(markdown: string, rule?: Parameters<typeof parseEssay>[1]): EssayModel {
  const model = parseEssay(markdown, rule);
  expect(model).not.toBeNull();
  if (!model) throw new Error("Expected a valid essay model");
  return model;
}

function validTitle(model: EssayModel) {
  expect(model.title).not.toBeNull();
  if (!model.title) throw new Error("Expected an essay title");
  return model.title;
}

function resolveWithRules(
  markdown: string,
  rules: EssayRule[],
  sourcePath = LEGACY_PATH,
  explicitMarkersEnabled = false,
) {
  return resolveEssay(markdown, sourcePath, { explicitMarkersEnabled, rules });
}

function validMarkedModel(markdown: string, rules: EssayRule[] = []): EssayModel {
  const model = resolveEssay(markdown, "notes/任意目录/范文.md", {
    explicitMarkersEnabled: true,
    rules,
  });
  expect(model).not.toBeNull();
  if (!model) throw new Error("Expected a valid marked essay model");
  return model;
}

describe("parseEssay", () => {
  it("parses the shared title, paragraphs and line decorations", () => {
    const model = validModel(SAMPLE);
    expect(validTitle(model).text).toBe("小网格要兜住大民生");
    expect(model.boundaryKind).toBe("headings");
    expect(model.startBoundaryLine).toBe(6);
    expect(model.endBoundaryLine).toBe(14);
    expect(model.startLine).toBe(8);
    expect(model.endLine).toBe(12);
    expect(model.paragraphs.map((paragraph) => paragraph.text)).toEqual(["第一段。", "第二段。"]);
    expect(model.lines.map((line) => line.kind)).toEqual([
      "title",
      "blank",
      "paragraph",
      "blank",
      "paragraph",
    ]);
    expect(model.lines[0].isRegionStart).toBe(true);
    expect(model.lines[4].isRegionEnd).toBe(true);
    expect(model.lines[2].isParagraphStart).toBe(true);
    expect(model.lines[4].isParagraphStart).toBe(true);
  });

  it("handles CRLF without retaining carriage returns or corrupting offsets", () => {
    const markdown = "## 一、范文展示\r\n\r\n### 标题\r\n\r\n正文一\r\n\r\n正文二\r\n## 二、范文解读";
    const model = validModel(markdown);
    const title = validTitle(model);
    expect(title.text).toBe("标题");
    expect(title.source.from).toBe(markdown.indexOf("### 标题"));
    expect(title.source.to).toBe(markdown.indexOf("\r\n", title.source.from));
    expect(title.source.endWithEol).toBe(title.source.to + 2);
    expect(title.source.text).not.toContain("\r");
    expect(model.paragraphs[1].from).toBe(markdown.indexOf("正文二"));
    expect(model.paragraphs[1].to).toBe(markdown.indexOf("\r\n", model.paragraphs[1].from));
  });

  it("groups consecutive physical lines into one paragraph", () => {
    const model = validModel(
      "## 一、范文展示\n### 标题\n第一行\n续行\n\n第二段\n## 二、范文解读",
    );
    expect(model.paragraphs).toHaveLength(2);
    expect(model.paragraphs[0]).toMatchObject({ startLine: 2, endLine: 3, text: "第一行\n续行" });
    const paragraphLines = model.lines.filter((line) => line.paragraphIndex === 0);
    expect(paragraphLines.map((line) => line.isParagraphStart)).toEqual([true, false]);
  });

  it("accepts paragraphs without an H3 and starts the region at the first paragraph", () => {
    const model = validModel("## 一、范文展示\n\n第一段。\n\n第二段。\n## 二、范文解读");
    expect(model.title).toBeNull();
    expect(model.startLine).toBe(2);
    expect(model.paragraphs.map((paragraph) => paragraph.text)).toEqual(["第一段。", "第二段。"]);
    expect(model.lines.map((line) => line.kind)).toEqual(["paragraph", "blank", "paragraph"]);
    expect(model.lines[0].isRegionStart).toBe(true);
    expect(model.lines[2].isRegionEnd).toBe(true);
  });

  it("accepts a single paragraph without manufacturing a title", () => {
    const model = validModel("## 一、范文展示\n只有一段正文。\n## 二、范文解读");
    expect(model.title).toBeNull();
    expect(model.paragraphs).toHaveLength(1);
    expect(model.lines).toHaveLength(1);
    expect(model.lines[0]).toMatchObject({
      kind: "paragraph",
      isRegionStart: true,
      isRegionEnd: true,
    });
  });

  it("uses custom literal start and end H2 headings", () => {
    const model = validModel("## 示例开始\n正文\n## 示例结束", {
      startHeading: "示例开始",
      endHeading: "示例结束",
    });
    expect(model.startHeading).toBe("示例开始");
    expect(model.paragraphs[0].text).toBe("正文");
  });

  it("ignores fake boundaries inside backtick and tilde fences", () => {
    const fakeOnly = "```md\n## 一、范文展示\n### 假标题\n假正文\n## 二、范文解读\n```";
    expect(parseEssay(fakeOnly)).toBeNull();

    const model = validModel(
      "~~~md\n## 一、范文展示\n## 二、范文解读\n~~~\n" + SAMPLE,
    );
    expect(validTitle(model).text).toBe("小网格要兜住大民生");
  });

  it.each([
    ["missing start", "### 标题\n正文\n## 二、范文解读"],
    ["missing end", "## 一、范文展示\n### 标题\n正文"],
    ["reversed", "## 二、范文解读\n## 一、范文展示\n### 标题\n正文"],
    ["duplicate", "## 一、范文展示\n## 一、范文展示\n### 标题\n正文\n## 二、范文解读"],
    ["multiple titles", "## 一、范文展示\n### 标题一\n### 标题二\n正文\n## 二、范文解读"],
    ["misplaced title", "## 一、范文展示\n正文\n### 标题\n## 二、范文解读"],
    ["empty region", "## 一、范文展示\n## 二、范文解读"],
    ["no paragraph", "## 一、范文展示\n### 标题\n## 二、范文解读"],
    ["unsupported list", "## 一、范文展示\n### 标题\n- 列表\n## 二、范文解读"],
    ["inner fence", "## 一、范文展示\n### 标题\n```\n正文\n```\n## 二、范文解读"],
  ])("returns null for %s", (_name, markdown) => {
    expect(parseEssay(markdown)).toBeNull();
  });
});

describe("custom rule resolution", () => {
  const ruleA = createEssayRule({
    id: "a",
    directory: "notes/custom",
    startHeading: "开始 A",
    endHeading: "结束 A",
  });
  const ruleB = createEssayRule({
    id: "b",
    directory: "notes/custom",
    startHeading: "开始 B",
    endHeading: "结束 B",
  });
  const markdown = [
    "## 开始 A",
    "### 标题 A",
    "正文 A",
    "## 结束 A",
    "## 开始 B",
    "### 标题 B",
    "正文 B",
    "## 结束 B",
  ].join("\n");

  it("uses the first valid matching rule in user order", () => {
    const first = resolveWithRules(markdown, [ruleA, ruleB], "notes/custom/essay.md");
    expect(validTitle(first as EssayModel).text).toBe("标题 A");

    const reordered = resolveWithRules(markdown, [ruleB, ruleA], "notes/custom/essay.md");
    expect(validTitle(reordered as EssayModel).text).toBe("标题 B");
  });

  it("skips disabled rules and files outside their direct directory", () => {
    const disabled = { ...ruleA, enabled: false };
    const model = resolveWithRules(markdown, [disabled, ruleB], "notes/custom/essay.md");
    expect(validTitle(model as EssayModel).text).toBe("标题 B");
    expect(resolveWithRules(markdown, [ruleA], "notes/custom/nested/essay.md")).toBeNull();
    expect(resolveWithRules(markdown, [ruleA], "notes/other/essay.md")).toBeNull();
  });
});

describe("regex heading rules", () => {
  const partialRule = createEssayRule({
    matchMode: "regex",
    startHeading: "范文(展示|示例)",
    endHeading: "^二、范文解读$",
  });

  it("uses partial RegExp.test matching and stores the actual start heading", () => {
    const model = validModel("## 一、范文展示\n正文\n## 二、范文解读", partialRule);
    expect(model.startHeading).toBe("一、范文展示");
    expect(model.paragraphs[0].text).toBe("正文");

    const alternate = validModel("## 三、范文示例\n正文\n## 二、范文解读", partialRule);
    expect(alternate.startHeading).toBe("三、范文示例");
    expect(parseEssay("## 一、范文展示\n正文\n## 二、范文解读补充", partialRule)).toBeNull();
  });

  it("supports anchored and Unicode expressions consistently across parses", () => {
    const rule = createEssayRule({
      matchMode: "regex",
      startHeading: "^\\p{Script=Han}+、范文$",
      endHeading: "^完$",
    });
    const markdown = "## 中文、范文\n正文\n## 完";
    const first = validModel(markdown, rule);
    const second = validModel(markdown, rule);
    expect(first.startHeading).toBe("中文、范文");
    expect(second.paragraphs).toEqual(first.paragraphs);
    expect(parseEssay("## 123中文、范文\n正文\n## 完", rule)).toBeNull();
  });

  it("does not interpret metacharacters in literal mode", () => {
    const rule = {
      matchMode: "literal" as const,
      startHeading: "范文(展示|示例)",
      endHeading: "结束",
    };
    expect(parseEssay("## 一、范文展示\n正文\n## 结束", rule)).toBeNull();
    expect(validModel("## 范文(展示|示例)\n正文\n## 结束", rule).startHeading).toBe("范文(展示|示例)");
  });

  it("fails closed for invalid expressions", () => {
    expect(parseEssay("## 开始\n正文\n## 结束", {
      matchMode: "regex",
      startHeading: "([",
      endHeading: "^结束$",
    })).toBeNull();
    expect(parseEssay("## 开始\n正文\n## 结束", {
      matchMode: "regex",
      startHeading: "^开始$",
      endHeading: "([",
    })).toBeNull();
  });

  it("rejects duplicate and overlapping boundary matches", () => {
    expect(parseEssay("## 一、范文展示\n正文\n## 二、范文示例\n## 二、范文解读", partialRule)).toBeNull();
    expect(parseEssay("## 相同\n正文\n## 结束", {
      matchMode: "regex",
      startHeading: "^相同$",
      endHeading: "相同|结束",
    })).toBeNull();
  });

  it("resolves regex rules through normal directory and priority handling", () => {
    const rule = createEssayRule({
      id: "regex-path",
      directory: "notes/custom",
      matchMode: "regex",
      startHeading: "案例(开始|展示)",
      endHeading: "案例结束$",
    });
    const model = resolveWithRules(
      "## 一、案例展示\n正文\n## 案例结束",
      [rule],
      "notes/custom/essay.md",
    );
    expect(model?.startHeading).toBe("一、案例展示");
    expect(resolveWithRules("## 一、案例展示\n正文\n## 案例结束", [rule], "notes/other/essay.md")).toBeNull();
  });
});

describe("explicit marker resolution", () => {
  it("recognizes a titled region outside every configured directory", () => {
    const model = validMarkedModel([
      "标记前的内容。",
      "<!-- essay-formatter start -->",
      "### 标记标题",
      "第一段。",
      "",
      "第二段。",
      "<!-- essay-formatter end -->",
      "标记后的内容。",
    ].join("\n"));
    expect(model.boundaryKind).toBe("markers");
    expect(model.startHeading).toBeNull();
    expect(validTitle(model).text).toBe("标记标题");
    expect(model.startBoundaryLine).toBe(1);
    expect(model.endBoundaryLine).toBe(6);
    expect(model.paragraphs.map((paragraph) => paragraph.text)).toEqual(["第一段。", "第二段。"]);
  });

  it("recognizes titleless and single-paragraph regions with CRLF", () => {
    const markdown = "<!-- essay-formatter start -->\r\n第一段。\r\n\r\n第二段。\r\n<!-- essay-formatter end -->";
    const model = validMarkedModel(markdown);
    expect(model.title).toBeNull();
    expect(model.paragraphs.map((paragraph) => paragraph.text)).toEqual(["第一段。", "第二段。"]);
    expect(model.startLine).toBe(1);

    const single = validMarkedModel("<!-- essay-formatter start -->\n只有一段。\n<!-- essay-formatter end -->");
    expect(single.title).toBeNull();
    expect(single.lines[0]).toMatchObject({ isRegionStart: true, isRegionEnd: true });
  });

  it("gives a valid marked region precedence over a heading rule", () => {
    const markdown = [
      SAMPLE,
      "<!-- essay-formatter start -->",
      "标记正文。",
      "<!-- essay-formatter end -->",
    ].join("\n");
    const model = resolveWithRules(markdown, [DEFAULT_ESSAY_RULE], LEGACY_PATH, true);
    expect(model?.boundaryKind).toBe("markers");
    expect(model?.title).toBeNull();
    expect(model?.paragraphs[0].text).toBe("标记正文。");
  });

  it("ignores marker examples inside backtick and tilde fences", () => {
    const fakeOnly = [
      "```md",
      "<!-- essay-formatter start -->",
      "假正文",
      "<!-- essay-formatter end -->",
      "```",
    ].join("\n");
    expect(resolveWithRules(fakeOnly, [], LEGACY_PATH, true)).toBeNull();

    const model = validMarkedModel([
      "~~~md",
      "<!-- essay-formatter start -->",
      "<!-- essay-formatter end -->",
      "~~~",
      "<!-- essay-formatter start -->",
      "真正的正文。",
      "<!-- essay-formatter end -->",
    ].join("\n"));
    expect(model.paragraphs[0].text).toBe("真正的正文。");
  });

  it.each([
    ["missing start", "正文\n<!-- essay-formatter end -->"],
    ["missing end", "<!-- essay-formatter start -->\n正文"],
    ["duplicate start", "<!-- essay-formatter start -->\n<!-- essay-formatter start -->\n正文\n<!-- essay-formatter end -->"],
    ["duplicate end", "<!-- essay-formatter start -->\n正文\n<!-- essay-formatter end -->\n<!-- essay-formatter end -->"],
    ["reversed", "<!-- essay-formatter end -->\n正文\n<!-- essay-formatter start -->"],
    ["nested", "<!-- essay-formatter start -->\n<!-- essay-formatter start -->\n正文\n<!-- essay-formatter end -->\n<!-- essay-formatter end -->"],
    ["empty", "<!-- essay-formatter start -->\n<!-- essay-formatter end -->"],
    ["title only", "<!-- essay-formatter start -->\n### 标题\n<!-- essay-formatter end -->"],
    ["unsupported list", "<!-- essay-formatter start -->\n- 列表\n<!-- essay-formatter end -->"],
  ])("returns null for %s", (_name, markdown) => {
    expect(resolveWithRules(markdown, [], LEGACY_PATH, true)).toBeNull();
  });

  it("does not fall back to a heading rule after explicit markers claim a file", () => {
    const malformed = `<!-- essay-formatter start -->\n${SAMPLE}`;
    expect(resolveWithRules(malformed, [DEFAULT_ESSAY_RULE], LEGACY_PATH, true)).toBeNull();
  });

  it("ignores markers when disabled and allows a legacy heading rule", () => {
    const markedLegacy = SAMPLE
      .replace("## 一、范文展示", "## 一、范文展示\n<!-- essay-formatter start -->")
      .replace("## 二、范文解读", "<!-- essay-formatter end -->\n## 二、范文解读");
    const model = resolveWithRules(markedLegacy, [DEFAULT_ESSAY_RULE], LEGACY_PATH, false);
    expect(model?.boundaryKind).toBe("headings");
    expect(validTitle(model as EssayModel).text).toBe("小网格要兜住大民生");
    expect(resolveWithRules("<!-- essay-formatter start -->\n正文\n<!-- essay-formatter end -->", [], LEGACY_PATH, false)).toBeNull();
  });
});

describe("rule path matching", () => {
  it("accepts only direct Markdown files in the reference essay directory", () => {
    expect(isTargetEssayPath(LEGACY_PATH)).toBe(true);
  });

  it.each([
    "notes/14-热点话题100个/习题政策篇/热点001-网格治理.md",
    "notes/14-热点话题100个/参考范文篇2/热点001-网格治理.md",
    "notes/14-热点话题100个/参考范文篇/nested/热点001-网格治理.md",
    "notes/14-热点话题100个/参考范文篇/热点001-网格治理.txt",
    "/notes/14-热点话题100个/参考范文篇/热点001-网格治理.md",
  ])("rejects %s", (path) => {
    expect(isTargetEssayPath(path)).toBe(false);
  });

  it("normalizes custom directory separators without matching nested files", () => {
    const rule = createEssayRule({ directory: "/notes\\custom/" });
    expect(rule.directory).toBe("notes/custom");
    expect(matchesEssayRulePath("notes/custom/essay.md", rule)).toBe(true);
    expect(matchesEssayRulePath("notes/custom/nested/essay.md", rule)).toBe(false);
    expect(matchesEssayRulePath("notes/custom-other/essay.md", rule)).toBe(false);
  });
});
