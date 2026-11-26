export const ESSAY_DIRECTORY = "notes/14-热点话题100个/参考范文篇";

export type HeadingMatchMode = "literal" | "regex";

export interface EssayRule {
  id: string;
  name: string;
  directory: string;
  startHeading: string;
  endHeading: string;
  matchMode: HeadingMatchMode;
  enabled: boolean;
}

export interface EssayFormatterSettings {
  enabled: boolean;
  explicitMarkersEnabled: boolean;
  rules: EssayRule[];
}

export const DEFAULT_ESSAY_RULE: EssayRule = {
  id: "reference-essays",
  name: "热点话题参考范文",
  directory: ESSAY_DIRECTORY,
  startHeading: "一、范文展示",
  endHeading: "二、范文解读",
  matchMode: "literal",
  enabled: true,
};

let ruleIdCounter = 0;

function createRuleId(): string {
  ruleIdCounter += 1;
  return `essay-rule-${Date.now().toString(36)}-${ruleIdCounter.toString(36)}`;
}

export function normalizeRuleDirectory(directory: string): string {
  return directory
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+|\/+$/g, "");
}

export function compileHeadingRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, "u");
  } catch {
    return null;
  }
}

function hasValidHeadingPatterns(
  startHeading: string,
  endHeading: string,
  matchMode: HeadingMatchMode,
): boolean {
  return matchMode === "literal" || (
    compileHeadingRegex(startHeading) !== null && compileHeadingRegex(endHeading) !== null
  );
}

export function createEssayRule(
  values: Partial<Omit<EssayRule, "id">> & { id?: string } = {},
): EssayRule {
  return {
    id: values.id?.trim() || createRuleId(),
    name: values.name?.trim() || "自定义规则",
    directory: normalizeRuleDirectory(values.directory ?? "notes"),
    startHeading: values.startHeading?.trim() || "一、范文展示",
    endHeading: values.endHeading?.trim() || "二、范文解读",
    matchMode: values.matchMode === "regex" ? "regex" : "literal",
    enabled: values.enabled ?? true,
  };
}

export function applyEssayRulePatch(
  rule: EssayRule,
  patch: Partial<EssayRule>,
): EssayRule | null {
  const updated = { ...rule, ...patch, id: rule.id };
  const directory = normalizeRuleDirectory(updated.directory);
  const startHeading = updated.startHeading.trim();
  const endHeading = updated.endHeading.trim();
  const matchMode = updated.matchMode === "regex" ? "regex" : "literal";
  if (
    !directory ||
    !startHeading ||
    !endHeading ||
    startHeading === endHeading ||
    !hasValidHeadingPatterns(startHeading, endHeading, matchMode)
  ) {
    return null;
  }

  return { ...updated, directory, startHeading, endHeading, matchMode };
}

export function createDefaultSettings(): EssayFormatterSettings {
  return {
    enabled: true,
    explicitMarkersEnabled: false,
    rules: [{ ...DEFAULT_ESSAY_RULE }],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeRule(value: unknown): EssayRule | null {
  if (!isRecord(value)) {
    return null;
  }

  const directory = typeof value.directory === "string" ? normalizeRuleDirectory(value.directory) : "";
  const startHeading = typeof value.startHeading === "string" ? value.startHeading.trim() : "";
  const endHeading = typeof value.endHeading === "string" ? value.endHeading.trim() : "";
  const matchMode = value.matchMode === "regex" ? "regex" : "literal";
  if (
    !directory ||
    !startHeading ||
    !endHeading ||
    startHeading === endHeading ||
    !hasValidHeadingPatterns(startHeading, endHeading, matchMode)
  ) {
    return null;
  }

  return createEssayRule({
    id: typeof value.id === "string" ? value.id : undefined,
    name: typeof value.name === "string" ? value.name : undefined,
    directory,
    startHeading,
    endHeading,
    matchMode,
    enabled: typeof value.enabled === "boolean" ? value.enabled : true,
  });
}

export function normalizeSettings(saved: unknown): EssayFormatterSettings {
  const defaults = createDefaultSettings();
  if (!isRecord(saved)) {
    return defaults;
  }

  return {
    enabled: typeof saved.enabled === "boolean" ? saved.enabled : defaults.enabled,
    explicitMarkersEnabled:
      typeof saved.explicitMarkersEnabled === "boolean"
        ? saved.explicitMarkersEnabled
        : defaults.explicitMarkersEnabled,
    rules: Array.isArray(saved.rules)
      ? saved.rules.map(normalizeRule).filter((rule): rule is EssayRule => rule !== null)
      : defaults.rules,
  };
}
