import { App, MarkdownView, Plugin, PluginSettingTab, Setting } from "obsidian";
import { getMatchingEssayRules, resolveEssay } from "./essay-model";
import {
  applyEssayRulePatch,
  createDefaultSettings,
  createEssayRule,
  normalizeSettings,
  type EssayFormatterSettings,
  type EssayRule,
} from "./settings";
import { decorateReadingSection, ReadingSectionSnapshot } from "./reading-view";

const ENABLED_BODY_CLASS = "obsidian-essay-formatter-enabled";

function sameSection(
  before: ReadingSectionSnapshot,
  after: ReadingSectionSnapshot | null,
): after is ReadingSectionSnapshot {
  return Boolean(
    after &&
      before.lineStart === after.lineStart &&
      before.lineEnd === after.lineEnd &&
      before.text === after.text,
  );
}

export default class EssayFormatterPlugin extends Plugin {
  settings: EssayFormatterSettings = createDefaultSettings();
  private settingsRevision = 0;

  async onload() {
    this.settings = normalizeSettings(await this.loadData());
    this.syncBodyClass();

    this.registerMarkdownPostProcessor(async (el, context) => {
      if (!context.sourcePath.endsWith(".md")) {
        return;
      }

      const settings = this.settings;
      const settingsRevision = this.settingsRevision;
      const matchingRules = getMatchingEssayRules(context.sourcePath, settings.rules);

      if (!settings.explicitMarkersEnabled && matchingRules.length === 0) {
        return;
      }

      const before = context.getSectionInfo(el);
      const file = this.app.vault.getFileByPath(context.sourcePath);
      if (!before || !file) {
        return;
      }

      try {
        const model = resolveEssay(await this.app.vault.cachedRead(file), context.sourcePath, settings);
        if (!model) {
          return;
        }

        const after = context.getSectionInfo(el);
        if (settingsRevision !== this.settingsRevision || !sameSection(before, after)) {
          return;
        }
        decorateReadingSection(el, model, after);
      } catch {
        // A stale or unavailable render section should leave the original preview untouched.
      }
    });

    this.addSettingTab(new EssayFormatterSettingTab(this.app, this));
    this.addCommand({
      id: "toggle-essay-formatting",
      name: "切换范文排版",
      callback: async () => {
        await this.setEnabled(!this.settings.enabled);
      },
    });
  }

  onunload() {
    document.body.classList.remove(ENABLED_BODY_CLASS);
  }

  async setEnabled(enabled: boolean) {
    this.settings = { ...this.settings, enabled };
    this.settingsRevision += 1;
    this.syncBodyClass();
    await this.saveData(this.settings);
  }

  async setRecognitionSettings(settings: EssayFormatterSettings) {
    this.settings = settings;
    this.settingsRevision += 1;
    await this.saveData(this.settings);
    this.refreshReadingViews();
  }

  private refreshReadingViews() {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.getMode() === "preview") {
        view.previewMode.rerender(true);
      }
    }
  }

  private syncBodyClass() {
    document.body.classList.toggle(ENABLED_BODY_CLASS, this.settings.enabled);
  }
}

class EssayFormatterSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: EssayFormatterPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "范文排版" });
    containerEl.createEl("p", {
      text: "按显式标记或自定义标题规则美化阅读视图，不修改 Markdown 正文。",
      cls: "setting-item-description",
    });

    new Setting(containerEl)
      .setName("启用范文排版")
      .setDesc("仅控制阅读模式；关闭后立即恢复原始显示。源码模式和实时预览始终不受影响。")
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.enabled).onChange(async (value) => {
          await this.plugin.setEnabled(value);
        });
      });

    new Setting(containerEl)
      .setName("启用显式标记识别")
      .setDesc(
        "识别任意 Markdown 文件中独立成行的 <!-- essay-formatter start --> 和 <!-- essay-formatter end -->。默认关闭。",
      )
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.explicitMarkersEnabled).onChange(async (value) => {
          await this.plugin.setRecognitionSettings({
            ...this.plugin.settings,
            explicitMarkersEnabled: value,
          });
        });
      });

    containerEl.createEl("h3", { text: "标题识别规则" });
    containerEl.createEl("p", {
      text: "规则按列表顺序识别，仅匹配目录中的直接 Markdown 子文件。精确文本按完整标题匹配；正则按部分匹配，可用 ^ 和 $ 锚定，无需 / 分隔符。非法正则或重复命中不会排版。",
      cls: "setting-item-description",
    });

    this.plugin.settings.rules.forEach((rule, index) => this.displayRule(rule, index));

    new Setting(containerEl).addButton((button) => {
      button
        .setButtonText("添加规则")
        .setCta()
        .onClick(async () => {
          const rule = createEssayRule({
            name: `自定义规则 ${this.plugin.settings.rules.length + 1}`,
          });
          await this.updateRules([...this.plugin.settings.rules, rule]);
          this.display();
        });
    });
  }

  private displayRule(rule: EssayRule, index: number): void {
    const ruleEl = this.containerEl.createDiv({ cls: "oe-essay-rule" });
    new Setting(ruleEl)
      .setName(rule.name || `规则 ${index + 1}`)
      .setDesc(`优先级 ${index + 1}`)
      .addToggle((toggle) => {
        toggle.setValue(rule.enabled).onChange(async (value) => {
          await this.updateRule(rule.id, { enabled: value });
        });
      })
      .addExtraButton((button) => {
        button
          .setIcon("arrow-up")
          .setTooltip("上移规则")
          .setDisabled(index === 0)
          .onClick(async () => {
            await this.moveRule(index, -1);
          });
      })
      .addExtraButton((button) => {
        button
          .setIcon("arrow-down")
          .setTooltip("下移规则")
          .setDisabled(index === this.plugin.settings.rules.length - 1)
          .onClick(async () => {
            await this.moveRule(index, 1);
          });
      })
      .addExtraButton((button) => {
        button
          .setIcon("trash-2")
          .setTooltip("删除规则")
          .onClick(async () => {
            await this.updateRules(this.plugin.settings.rules.filter(({ id }) => id !== rule.id));
            this.display();
          });
      });

    new Setting(ruleEl).setName("规则名称").addText((text) => {
      text.setValue(rule.name).onChange(async (value) => {
        await this.updateRule(rule.id, { name: value });
      });
    });

    new Setting(ruleEl).setName("目录").addText((text) => {
      text
        .setPlaceholder("notes/14-热点话题100个/参考范文篇")
        .setValue(rule.directory)
        .onChange(async (value) => {
          await this.updateRule(rule.id, { directory: value });
        });
    });

    new Setting(ruleEl)
      .setName("标题匹配方式")
      .setDesc("对开始和结束 H2 使用相同的匹配方式。")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("literal", "精确文本")
          .addOption("regex", "正则表达式")
          .setValue(rule.matchMode)
          .onChange(async (value) => {
            await this.updateRule(rule.id, { matchMode: value as EssayRule["matchMode"] });
            this.display();
          });
      });

    new Setting(ruleEl)
      .setName(rule.matchMode === "regex" ? "开始 H2 正则" : "开始 H2 标题")
      .setDesc(rule.matchMode === "regex" ? "JavaScript 正则，使用 u 标志，不含 /.../ 分隔符。" : "H2 完整文本，精确匹配。")
      .addText((text) => {
        text
          .setPlaceholder(rule.matchMode === "regex" ? "范文(展示|示例)" : "一、范文展示")
          .setValue(rule.startHeading)
          .onChange(async (value) => {
            await this.updateRule(rule.id, { startHeading: value });
          });
      });

    new Setting(ruleEl)
      .setName(rule.matchMode === "regex" ? "结束 H2 正则" : "结束 H2 标题")
      .setDesc(rule.matchMode === "regex" ? "部分匹配；需要整行匹配时自行添加 ^ 和 $。" : "H2 完整文本，精确匹配。")
      .addText((text) => {
        text
          .setPlaceholder(rule.matchMode === "regex" ? "^二、范文解读$" : "二、范文解读")
          .setValue(rule.endHeading)
          .onChange(async (value) => {
            await this.updateRule(rule.id, { endHeading: value });
          });
      });
  }

  private async updateRule(id: string, patch: Partial<EssayRule>): Promise<void> {
    const current = this.plugin.settings.rules.find((rule) => rule.id === id);
    if (!current) {
      return;
    }
    const updated = applyEssayRulePatch(current, patch);
    if (!updated) {
      return;
    }

    const rules = this.plugin.settings.rules.map((rule) => (rule.id === id ? updated : rule));
    await this.updateRules(rules);
  }

  private async updateRules(rules: EssayRule[]): Promise<void> {
    await this.plugin.setRecognitionSettings({ ...this.plugin.settings, rules });
  }

  private async moveRule(index: number, offset: number): Promise<void> {
    const target = index + offset;
    if (target < 0 || target >= this.plugin.settings.rules.length) {
      return;
    }

    const rules = [...this.plugin.settings.rules];
    [rules[index], rules[target]] = [rules[target], rules[index]];
    await this.updateRules(rules);
    this.display();
  }
}
