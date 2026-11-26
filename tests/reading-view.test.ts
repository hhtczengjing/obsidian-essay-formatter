// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { parseEssay, type EssayModel } from "../src/essay-model";
import {
  decorateReadingSection,
  decorateReadingSectionByHeadings,
} from "../src/reading-view";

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
    expect(decorateReadingSectionByHeadings(el)).toBe(true);
    expect(el.querySelectorAll(".oe-essay-block")).toHaveLength(3);
    expect(el.querySelector("h3")?.classList.contains("oe-essay-first")).toBe(true);
    expect(el.querySelector("p:last-child")?.classList.contains("oe-essay-last")).toBe(true);
  });

  it("rejects direct rendering without the fixed start or with unsupported content", () => {
    const noStart = document.createElement("div");
    noStart.innerHTML = "<h3>标题</h3><p>正文</p>";
    expect(decorateReadingSectionByHeadings(noStart)).toBe(false);
    expect(noStart.querySelector(".oe-essay-block")).toBeNull();

    const unsupported = fullFixture();
    unsupported.insertBefore(document.createElement("pre"), unsupported.querySelector("h3 + p"));
    expect(decorateReadingSectionByHeadings(unsupported)).toBe(false);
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

    expect(decorateReadingSectionByHeadings(el)).toBe(false);
    expect(el.querySelector(".oe-essay-block")).toBeNull();
  });

  it("is idempotent", () => {
    const el = fullFixture();
    const parsed = model();
    expect(decorateReadingSection(el, parsed, section(0, 9))).toBe(true);
    expect(decorateReadingSection(el, parsed, section(0, 9))).toBe(true);
    expect(el.querySelectorAll(".oe-essay-block")).toHaveLength(3);
  });
});
