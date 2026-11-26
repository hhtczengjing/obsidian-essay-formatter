// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { parseEssay, resolveEssay, type EssayModel } from "../src/essay-model";
import { decorateReadingSection } from "../src/reading-view";

const MARKDOWN = [
  "## 一、范文展示",
  "",
  "### 小网格要兜住大民生",
  "",
  "第一段。",
  "",
  "第二段。",
  "",
  "## 二、范文解读",
  "解读内容。",
].join("\n");

function model(): EssayModel {
  const result = parseEssay(MARKDOWN);
  if (!result) throw new Error("Invalid test fixture");
  return result;
}

function markedModel(markdown: string): EssayModel {
  const result = resolveEssay(markdown, "notes/任意目录/范文.md", {
    explicitMarkersEnabled: true,
    rules: [],
  });
  if (!result) throw new Error("Invalid marked test fixture");
  return result;
}

function section(lineStart: number, lineEnd: number, text = MARKDOWN) {
  return { lineStart, lineEnd, text };
}

function fullFixture() {
  const el = document.createElement("div");
  el.innerHTML = [
    "<h2>一、范文展示</h2>",
    "<h3>小网格要兜住大民生</h3>",
    "<p>第一段。</p>",
    "<p>第二段。</p>",
    "<h2>二、范文解读</h2>",
    "<p>解读内容。</p>",
  ].join("");
  return el;
}

describe("decorateReadingSection", () => {
  it("adds semantic and boundary classes without recreating nodes", () => {
    const el = fullFixture();
    const originalChildren = Array.from(el.children);
    const originalText = el.textContent;
    const changed = decorateReadingSection(el, model(), section(0, 9));

    expect(changed).toBe(true);
    expect(el.textContent).toBe(originalText);
    expect(Array.from(el.children)).toEqual(originalChildren);
    expect(el.querySelector("h3")?.classList.contains("oe-essay-title")).toBe(true);
    expect(el.querySelector("h3")?.classList.contains("oe-essay-first")).toBe(true);
    const paragraphs = el.querySelectorAll("p");
    expect(paragraphs[0].classList.contains("oe-essay-paragraph")).toBe(true);
    expect(paragraphs[1].classList.contains("oe-essay-last")).toBe(true);
    expect(paragraphs[2].classList.contains("oe-essay-block")).toBe(false);
    expect(el.querySelectorAll("h2.oe-essay-block")).toHaveLength(0);
  });

  it("supports Obsidian wrapper elements and preserves an existing link node", () => {
    const markdown = MARKDOWN.replace("第一段。", "第一段 [[网格|链接]]");
    const parsed = parseEssay(markdown);
    if (!parsed) throw new Error("Invalid link fixture");
    const el = document.createElement("div");
    el.innerHTML = [
      '<div class="el-h2"><h2>一、范文展示</h2></div>',
      '<div class="el-h3"><h3>小网格要兜住大民生</h3></div>',
      '<div class="el-p"><p>第一段 <a href="网格">链接</a></p></div>',
      '<div class="el-p"><p>第二段。</p></div>',
      '<div class="el-h2"><h2>二、范文解读</h2></div>',
    ].join("");
    const link = el.querySelector("a");

    expect(decorateReadingSection(el, parsed, section(0, 8, markdown))).toBe(true);
    expect(el.querySelector("a")).toBe(link);
    expect(el.querySelector(".el-h3")?.classList.contains("oe-essay-host")).toBe(true);
    expect(el.querySelectorAll(".oe-essay-paragraph")).toHaveLength(2);
  });

  it("decorates a section split before the final paragraph using global boundaries", () => {
    const el = document.createElement("div");
    el.innerHTML = "<h3>小网格要兜住大民生</h3><p>第一段。</p>";
    const text = ["### 小网格要兜住大民生", "", "第一段。"].join("\n");
    expect(decorateReadingSection(el, model(), section(2, 4, text))).toBe(true);
    expect(el.querySelector("h3")?.classList.contains("oe-essay-first")).toBe(true);
    expect(el.querySelector("p")?.classList.contains("oe-essay-last")).toBe(false);

    const finalSection = document.createElement("div");
    finalSection.innerHTML = "<p>第二段。</p>";
    expect(decorateReadingSection(finalSection, model(), section(6, 6, "第二段。"))).toBe(true);
    expect(finalSection.querySelector("p")?.classList.contains("oe-essay-last")).toBe(true);
    expect(finalSection.querySelector("p")?.classList.contains("oe-essay-first")).toBe(false);
  });

  it("supports Obsidian 1.15 sectionInfo containing the full document text", () => {
    const titleSection = document.createElement("div");
    titleSection.innerHTML = '<div class="el-h3"><h3>小网格要兜住大民生</h3></div>';
    expect(decorateReadingSection(titleSection, model(), section(2, 2, MARKDOWN))).toBe(true);
    expect(titleSection.querySelector("h3")?.classList.contains("oe-essay-first")).toBe(true);

    const paragraphSection = document.createElement("div");
    paragraphSection.innerHTML = '<div class="el-p"><p>第二段。</p></div>';
    expect(decorateReadingSection(paragraphSection, model(), section(6, 6, MARKDOWN))).toBe(true);
    expect(paragraphSection.querySelector("p")?.classList.contains("oe-essay-last")).toBe(true);
  });

  it("leaves unrelated and ambiguous sections untouched", () => {
    const unrelated = fullFixture();
    expect(decorateReadingSection(unrelated, model(), section(9, 9, "解读内容。"))).toBe(false);
    expect(unrelated.querySelector(".oe-essay-block")).toBeNull();

    const ambiguous = fullFixture();
    ambiguous.insertBefore(document.createElement("p"), ambiguous.querySelector("h3 + p"));
    expect(decorateReadingSection(ambiguous, model(), section(0, 9))).toBe(false);
    expect(ambiguous.querySelector(".oe-essay-block")).toBeNull();

    const wrongCount = document.createElement("div");
    wrongCount.innerHTML = "<p>第二段。</p><p>额外段落。</p>";
    expect(decorateReadingSection(wrongCount, model(), section(6, 6, "第二段。"))).toBe(false);
    expect(wrongCount.querySelector(".oe-essay-block")).toBeNull();
  });

  it("decorates a real heading section even when the ending H2 is in the next section", () => {
    const el = document.createElement("div");
    el.innerHTML = [
      "<h2>一、范文展示</h2>",
      "<h3>小网格要兜住大民生</h3>",
      "<p>第一段。</p>",
      "<p>第二段。</p>",
    ].join("");
    expect(decorateReadingSection(el, model(), section(0, 6))).toBe(true);
    expect(el.querySelectorAll(".oe-essay-block")).toHaveLength(3);
    expect(el.querySelector("h3")?.classList.contains("oe-essay-first")).toBe(true);
    expect(el.querySelector("p:last-child")?.classList.contains("oe-essay-last")).toBe(true);
  });

  it("rejects rendered content that does not match the parsed source", () => {
    const unsupported = fullFixture();
    unsupported.insertBefore(document.createElement("pre"), unsupported.querySelector("h3 + p"));
    expect(decorateReadingSection(unsupported, model(), section(0, 9))).toBe(false);
    expect(unsupported.querySelector(".oe-essay-block")).toBeNull();
  });

  it("does not treat nested paragraphs as top-level essay content", () => {
    const el = document.createElement("div");
    el.innerHTML = [
      "<h2>一、范文展示</h2>",
      "<h3>小网格要兜住大民生</h3>",
      "<blockquote><p>引用段落。</p></blockquote>",
      "<p>正文段落。</p>",
      "<h2>二、范文解读</h2>",
    ].join("");

    expect(decorateReadingSection(el, model(), section(0, 9))).toBe(false);
    expect(el.querySelector(".oe-essay-block")).toBeNull();
  });

  it("decorates titleless custom heading rules without creating a title", () => {
    const el = document.createElement("div");
    el.innerHTML = [
      "<h2>作品开始</h2>",
      "<p>第一段。</p>",
      "<p>第二段。</p>",
      "<h2>作品结束</h2>",
    ].join("");
    const originalChildren = Array.from(el.children);

    const markdown = "## 作品开始\n第一段。\n\n第二段。\n## 作品结束";
    const parsed = parseEssay(markdown, {
      startHeading: "作品开始",
      endHeading: "作品结束",
    });
    if (!parsed) throw new Error("Invalid custom titleless fixture");
    expect(decorateReadingSection(el, parsed, section(0, 4, markdown))).toBe(true);
    expect(el.querySelector("h3")).toBeNull();
    expect(el.querySelector(".oe-essay-title")).toBeNull();
    expect(el.querySelectorAll(".oe-essay-paragraph")).toHaveLength(2);
    expect(el.querySelector("p")?.classList.contains("oe-essay-first")).toBe(true);
    expect(el.querySelectorAll("p")[1].classList.contains("oe-essay-last")).toBe(true);
    expect(Array.from(el.children)).toEqual(originalChildren);
  });

  it("source-verifies a titleless heading region without styling later analysis", () => {
    const markdown = "## 一、范文展示\n第一段。\n\n第二段。\n## 二、范文解读\n解读内容。";
    const parsed = parseEssay(markdown);
    if (!parsed) throw new Error("Invalid titleless fixture");
    const el = document.createElement("div");
    el.innerHTML = [
      "<h2>一、范文展示</h2>",
      "<p>第一段。</p>",
      "<p>第二段。</p>",
      "<h2>二、范文解读</h2>",
      "<p>解读内容。</p>",
    ].join("");

    expect(decorateReadingSection(el, parsed, section(0, 4, markdown))).toBe(true);
    expect(el.querySelectorAll(".oe-essay-block")).toHaveLength(2);
    expect(el.querySelector("p")?.classList.contains("oe-essay-first")).toBe(true);
    expect(el.querySelectorAll("p")[1].classList.contains("oe-essay-last")).toBe(true);
    expect(el.querySelectorAll("p")[2].classList.contains("oe-essay-block")).toBe(false);
  });

  it("matches a titled marked region as a contiguous subsequence among unrelated content", () => {
    const markdown = [
      "标记前。",
      "<!-- essay-formatter start -->",
      "### 标记标题",
      "第一段。",
      "",
      "第二段。",
      "<!-- essay-formatter end -->",
      "标记后。",
    ].join("\n");
    const el = document.createElement("div");
    el.innerHTML = [
      "<p>标记前。</p>",
      "<h3>标记标题</h3>",
      "<p>第一段。</p>",
      "<p>第二段。</p>",
      "<p>标记后。</p>",
    ].join("");

    expect(decorateReadingSection(el, markedModel(markdown), section(0, 7, markdown))).toBe(true);
    const paragraphs = el.querySelectorAll("p");
    expect(paragraphs[0].classList.contains("oe-essay-block")).toBe(false);
    expect(paragraphs[3].classList.contains("oe-essay-block")).toBe(false);
    expect(el.querySelector("h3")?.classList.contains("oe-essay-first")).toBe(true);
    expect(paragraphs[2].classList.contains("oe-essay-last")).toBe(true);
  });

  it("matches a titleless marked region without touching surrounding paragraphs", () => {
    const markdown = [
      "标记前。",
      "<!-- essay-formatter start -->",
      "第一段。",
      "",
      "第二段。",
      "<!-- essay-formatter end -->",
      "标记后。",
    ].join("\n");
    const el = document.createElement("div");
    el.innerHTML = "<p>标记前。</p><p>第一段。</p><p>第二段。</p><p>标记后。</p>";

    expect(decorateReadingSection(el, markedModel(markdown), section(0, 6, markdown))).toBe(true);
    const paragraphs = el.querySelectorAll("p");
    expect(paragraphs[0].classList.contains("oe-essay-block")).toBe(false);
    expect(paragraphs[1].classList.contains("oe-essay-first")).toBe(true);
    expect(paragraphs[2].classList.contains("oe-essay-last")).toBe(true);
    expect(paragraphs[3].classList.contains("oe-essay-block")).toBe(false);
    expect(el.querySelector(".oe-essay-title")).toBeNull();
  });

  it("gives a single marked paragraph both boundary classes", () => {
    const markdown = "<!-- essay-formatter start -->\n唯一正文。\n<!-- essay-formatter end -->";
    const el = document.createElement("div");
    el.innerHTML = "<!-- essay-formatter start --><p>唯一正文。</p><!-- essay-formatter end -->";

    expect(decorateReadingSection(el, markedModel(markdown), section(0, 2, markdown))).toBe(true);
    const paragraph = el.querySelector("p");
    expect(paragraph?.classList.contains("oe-essay-first")).toBe(true);
    expect(paragraph?.classList.contains("oe-essay-last")).toBe(true);
    expect(paragraph?.classList.contains("oe-essay-title")).toBe(false);
  });

  it("fails closed for ambiguous or interrupted marked sequences", () => {
    const duplicateMarkdown = "相同正文。\n<!-- essay-formatter start -->\n相同正文。\n<!-- essay-formatter end -->";
    const duplicate = document.createElement("div");
    duplicate.innerHTML = "<p>相同正文。</p><p>相同正文。</p>";
    expect(decorateReadingSection(
      duplicate,
      markedModel(duplicateMarkdown),
      section(0, 3, duplicateMarkdown),
    )).toBe(false);
    expect(duplicate.querySelector(".oe-essay-block")).toBeNull();

    const markdown = "<!-- essay-formatter start -->\n第一段。\n\n第二段。\n<!-- essay-formatter end -->";
    const interrupted = document.createElement("div");
    interrupted.innerHTML = "<p>第一段。</p><div>其他块</div><p>第二段。</p>";
    expect(decorateReadingSection(interrupted, markedModel(markdown), section(0, 4, markdown))).toBe(false);
    expect(interrupted.querySelector(".oe-essay-block")).toBeNull();
  });

  it("uses the actual matched H2 for titleless regex-rule DOM verification", () => {
    const markdown = "## 第一节：案例展示\n正文一\n\n正文二\n## 附录：结束\n后续内容。";
    const parsed = parseEssay(markdown, {
      matchMode: "regex",
      startHeading: "^第[一二三四五六七八九十]+节：",
      endHeading: "^附录：",
    });
    if (!parsed) throw new Error("Invalid regex-rule fixture");
    expect(parsed.startHeading).toBe("第一节：案例展示");

    const el = document.createElement("div");
    el.innerHTML = [
      "<h2>第一节：案例展示</h2>",
      "<p>正文一</p>",
      "<p>正文二</p>",
      "<h2>附录：结束</h2>",
      "<p>后续内容。</p>",
    ].join("");
    expect(decorateReadingSection(el, parsed, section(0, 5, markdown))).toBe(true);
    expect(el.querySelectorAll(".oe-essay-paragraph")).toHaveLength(2);
    expect(el.querySelector("p")?.classList.contains("oe-essay-first")).toBe(true);
    expect(el.querySelectorAll("p")[1].classList.contains("oe-essay-last")).toBe(true);
    expect(el.querySelectorAll("p")[2].classList.contains("oe-essay-block")).toBe(false);
  });

  it("is idempotent", () => {
    const el = fullFixture();
    const parsed = model();
    expect(decorateReadingSection(el, parsed, section(0, 9))).toBe(true);
    expect(decorateReadingSection(el, parsed, section(0, 9))).toBe(true);
    expect(el.querySelectorAll(".oe-essay-block")).toHaveLength(3);
  });
});
