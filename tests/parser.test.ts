import { describe, expect, it } from "vitest";
import {
  isTargetEssayPath,
  parseEssay,
  type EssayModel,
} from "../src/essay-model";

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

function validModel(markdown: string): EssayModel {
  const model = parseEssay(markdown);
  expect(model).not.toBeNull();
  if (!model) throw new Error("Expected a valid essay model");
  return model;
}

describe("parseEssay", () => {
  it("parses the shared title, paragraphs and line decorations", () => {
    const model = validModel(SAMPLE);
    expect(model.title.text).toBe("小网格要兜住大民生");
    expect(model.startHeadingLine).toBe(6);
    expect(model.endHeadingLine).toBe(14);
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
    expect(model.title.text).toBe("标题");
    expect(model.title.source.from).toBe(markdown.indexOf("### 标题"));
    expect(model.title.source.to).toBe(markdown.indexOf("\r\n", model.title.source.from));
    expect(model.title.source.endWithEol).toBe(model.title.source.to + 2);
    expect(model.title.source.text).not.toContain("\r");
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

  it("ignores fake boundaries inside backtick and tilde fences", () => {
    const fakeOnly = "```md\n## 一、范文展示\n### 假标题\n假正文\n## 二、范文解读\n```";
    expect(parseEssay(fakeOnly)).toBeNull();

    const model = validModel(
      "~~~md\n## 一、范文展示\n## 二、范文解读\n~~~\n" + SAMPLE,
    );
    expect(model.title.text).toBe("小网格要兜住大民生");
  });

  it.each([
    ["missing start", "### 标题\n正文\n## 二、范文解读"],
    ["missing end", "## 一、范文展示\n### 标题\n正文"],
    ["reversed", "## 二、范文解读\n## 一、范文展示\n### 标题\n正文"],
    ["duplicate", "## 一、范文展示\n## 一、范文展示\n### 标题\n正文\n## 二、范文解读"],
    ["missing title", "## 一、范文展示\n正文\n## 二、范文解读"],
    ["multiple titles", "## 一、范文展示\n### 标题一\n### 标题二\n正文\n## 二、范文解读"],
    ["no paragraph", "## 一、范文展示\n### 标题\n## 二、范文解读"],
    ["unsupported list", "## 一、范文展示\n### 标题\n- 列表\n## 二、范文解读"],
    ["inner fence", "## 一、范文展示\n### 标题\n```\n正文\n```\n## 二、范文解读"],
  ])("returns null for %s", (_name, markdown) => {
    expect(parseEssay(markdown)).toBeNull();
  });
});

describe("isTargetEssayPath", () => {
  it("accepts only direct Markdown files in the reference essay directory", () => {
    expect(isTargetEssayPath("notes/14-热点话题100个/参考范文篇/热点001-网格治理.md")).toBe(true);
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
});
