import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import { isTargetEssayPath, parseEssay } from "./essay-model";
import {
  decorateReadingSection,
  decorateReadingSectionByHeadings,
  ReadingSectionSnapshot,
} from "./reading-view";

const ENABLED_BODY_CLASS = "obsidian-essay-formatter-enabled";

interface EssayFormatterSettings {
  enabled: boolean;
}

const DEFAULT_SETTINGS: EssayFormatterSettings = { enabled: true };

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
  settings: EssayFormatterSettings = { ...DEFAULT_SETTINGS };

  async onload() {
    const saved = await this.loadData();
    this.settings = {
      enabled: typeof saved?.enabled === "boolean" ? saved.enabled : DEFAULT_SETTINGS.enabled,
    };
    this.syncBodyClass();

    this.registerMarkdownPostProcessor(async (el, context) => {
      if (!isTargetEssayPath(context.sourcePath)) {
        return;
      }

      if (decorateReadingSectionByHeadings(el)) {
        return;
      }

      const before = context.getSectionInfo(el);
      const file = this.app.vault.getFileByPath(context.sourcePath);
      if (!before || !file) {
        return;
      }

      try {
        const model = parseEssay(await this.app.vault.cachedRead(file));
        if (!model) {
          return;
        }

        const after = context.getSectionInfo(el);
        if (!sameSection(before, after)) {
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
      name: "切换热点范文排版",
      callback: async () => {
        await this.setEnabled(!this.settings.enabled);
      },
    });
  }

  onunload() {
    document.body.classList.remove(ENABLED_BODY_CLASS);
  }

  async setEnabled(enabled: boolean) {
    this.settings.enabled = enabled;
    this.syncBodyClass();
    await this.saveData(this.settings);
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
    containerEl.createEl("h2", { text: "热点范文排版" });
    containerEl.createEl("p", {
      text: "仅美化“notes/14-热点话题100个/参考范文篇”中的范文展示区域，不修改 Markdown 正文。",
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
  }
}
