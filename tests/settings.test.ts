import { describe, expect, it } from "vitest";
import {
  applyEssayRulePatch,
  createDefaultSettings,
  createEssayRule,
  DEFAULT_ESSAY_RULE,
  normalizeSettings,
} from "../src/settings";

describe("settings defaults and migration", () => {
  it("keeps the legacy rule and disables explicit markers by default", () => {
    const settings = createDefaultSettings();
    expect(settings.enabled).toBe(true);
    expect(settings.explicitMarkersEnabled).toBe(false);
    expect(settings.rules).toEqual([DEFAULT_ESSAY_RULE]);
  });

  it("migrates legacy enabled-only data without changing the global switch", () => {
    const settings = normalizeSettings({ enabled: false });
    expect(settings.enabled).toBe(false);
    expect(settings.explicitMarkersEnabled).toBe(false);
    expect(settings.rules).toEqual([DEFAULT_ESSAY_RULE]);
  });

  it("preserves an intentionally empty rule list and the marker preference", () => {
    const settings = normalizeSettings({ enabled: true, explicitMarkersEnabled: true, rules: [] });
    expect(settings.explicitMarkersEnabled).toBe(true);
    expect(settings.rules).toEqual([]);
  });

  it("preserves valid rule IDs, order and disabled state while normalizing directories", () => {
    const first = createEssayRule({ id: "first", enabled: false, directory: "/notes\\first/" });
    const second = createEssayRule({
      id: "second",
      name: "第二条",
      directory: "notes/second",
      startHeading: "开始",
      endHeading: "结束",
    });
    const settings = normalizeSettings({ enabled: true, rules: [first, second] });
    expect(settings.rules.map((rule) => rule.id)).toEqual(["first", "second"]);
    expect(settings.rules[0]).toMatchObject({ enabled: false, directory: "notes/first" });
    expect(settings.rules[1]).toMatchObject({ name: "第二条", startHeading: "开始", endHeading: "结束" });
  });

  it("sanitizes malformed persisted rules and generates missing IDs", () => {
    const validWithoutId = {
      name: "有效规则",
      directory: "notes/valid",
      startHeading: "开始",
      endHeading: "结束",
      enabled: true,
    };
    const settings = normalizeSettings({
      rules: [
        validWithoutId,
        null,
        { directory: "notes/missing-headings" },
        { directory: "notes/same", startHeading: "相同", endHeading: "相同" },
      ],
    });
    expect(settings.rules).toHaveLength(1);
    expect(settings.rules[0].id).toMatch(/^essay-rule-/);
    expect(settings.rules[0].name).toBe("有效规则");
  });

  it("validates successive rule edits against the latest values", () => {
    const initial = createEssayRule({ startHeading: "A", endHeading: "B" });
    const changedStart = applyEssayRulePatch(initial, { startHeading: "C" });
    expect(changedStart).not.toBeNull();
    if (!changedStart) throw new Error("Expected a valid start-heading edit");

    expect(applyEssayRulePatch(changedStart, { endHeading: "C" })).toBeNull();
    expect(applyEssayRulePatch(changedStart, { endHeading: "A" })?.endHeading).toBe("A");
    expect(applyEssayRulePatch(initial, { startHeading: "B" })).toBeNull();
    expect(applyEssayRulePatch(initial, { directory: "" })).toBeNull();
  });

  it("migrates missing and unknown match modes to literal matching", () => {
    const legacyRule = {
      id: "legacy",
      name: "旧规则",
      directory: "notes/legacy",
      startHeading: "开始(一)",
      endHeading: "结束",
      enabled: true,
    };
    const migrated = normalizeSettings({ rules: [legacyRule] });
    expect(migrated.rules[0].matchMode).toBe("literal");

    const unknown = normalizeSettings({ rules: [{ ...legacyRule, matchMode: "regex " }] });
    expect(unknown.rules[0].matchMode).toBe("literal");
  });

  it("persists valid regex rules and rejects only invalid regex entries", () => {
    const valid = createEssayRule({
      id: "valid-regex",
      matchMode: "regex",
      startHeading: "范文(展示|示例)",
      endHeading: "^二、范文解读$",
    });
    const invalidStart = { ...valid, id: "invalid-start", startHeading: "([" };
    const invalidEnd = { ...valid, id: "invalid-end", endHeading: "([" };
    const settings = normalizeSettings({ rules: [valid, invalidStart, invalidEnd] });
    expect(settings.rules).toHaveLength(1);
    expect(settings.rules[0]).toMatchObject({ id: "valid-regex", matchMode: "regex" });
  });

  it("rejects invalid regex edits and mode switches", () => {
    const literal = createEssayRule({ startHeading: "([", endHeading: "结束" });
    expect(applyEssayRulePatch(literal, { matchMode: "regex" })).toBeNull();

    const regex = createEssayRule({
      matchMode: "regex",
      startHeading: "^开始",
      endHeading: "^结束$",
    });
    expect(applyEssayRulePatch(regex, { endHeading: "([" })).toBeNull();
    expect(applyEssayRulePatch(regex, { startHeading: "^新开始" })?.startHeading).toBe("^新开始");
  });

  it("does not share the mutable default rule array between instances", () => {
    const first = createDefaultSettings();
    const second = createDefaultSettings();
    first.rules[0].name = "已修改";
    first.rules.push(createEssayRule());
    expect(second.rules).toEqual([DEFAULT_ESSAY_RULE]);
    expect(DEFAULT_ESSAY_RULE.name).toBe("热点话题参考范文");
  });
});
