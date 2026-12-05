import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { isTargetEssayPath, parseEssay } from "../src/essay-model";

const vaultRoot = process.env.KNOWLEDGE_VAULT ?? resolve(process.cwd(), "../../knowledge-vault");
const essayDirectory = join(vaultRoot, "notes", "14-热点话题100个", "参考范文篇");

function digest(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

describe("real reference essay corpus", () => {
  it("reads all 100 essays without changing their contents", () => {
    expect(existsSync(essayDirectory), `Corpus directory not found: ${essayDirectory}`).toBe(true);
    const filenames = readdirSync(essayDirectory)
      .filter((filename) => /^热点\d{3}-.+\.md$/.test(filename))
      .sort();
    expect(filenames).toHaveLength(100);

    const numbers: number[] = [];
    for (const filename of filenames) {
      const path = join(essayDirectory, filename);
      const before = readFileSync(path, "utf8");
      const vaultPath = relative(vaultRoot, path).split(sep).join("/");
      expect(isTargetEssayPath(vaultPath)).toBe(true);

      const model = parseEssay(before);
      expect(model, filename).not.toBeNull();
      if (!model) continue;
      expect(model.title, filename).not.toBeNull();
      expect(model.title?.text.length ?? 0, filename).toBeGreaterThan(0);
      expect(model.paragraphs.length, filename).toBeGreaterThan(0);
      expect(model.startBoundaryLine).toBeLessThan(model.startLine);
      expect(model.endLine).toBeLessThan(model.endBoundaryLine);
      expect(model.lines[0].isRegionStart).toBe(true);
      expect(model.lines[model.lines.length - 1].isRegionEnd).toBe(true);
      model.lines.forEach((line, index) => {
        expect(line.line, filename).toBe(model.startLine + index);
      });

      const number = Number(filename.match(/^热点(\d{3})-/)?.[1]);
      numbers.push(number);
      expect(digest(readFileSync(path, "utf8")), filename).toBe(digest(before));
    }

    expect(numbers).toEqual(Array.from({ length: 100 }, (_, index) => index + 1));
  });
});
