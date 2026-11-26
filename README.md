# 热点范文排版（Obsidian Essay Formatter）

一个本地、非侵入式 Obsidian 插件：自动识别“热点话题100个／参考范文篇”的范文区域，在**阅读模式**下提供文章式排版，**不修改 Markdown 正文**。

## 功能

- 自动识别 `## 一、范文展示` 到 `## 二、范文解读` 之间的内容。
- 范文标题居中，正文首行缩进 2em。
- 使用 Songti SC／中文衬线字体，调整行距和段距。
- 浅色米白纸张背景、深色暖灰背景。
- 仅在阅读模式下生效；源码模式和实时预览始终保持 Obsidian 原始显示与编辑体验。
- 设置页和命令面板均可全局启停阅读模式排版，立即生效，无需重开笔记。

插件只处理以下目录的直接 Markdown 子文件：

```text
notes/14-热点话题100个/参考范文篇/
```

识别失败或目录不匹配时保持原始显示。阅读视图只给现有 DOM 节点增加 class，不移动或重建节点；插件不注册编辑器扩展，也不替换、隐藏正文。

## 开发

要求 Node.js 20 或更高版本。

```bash
npm install
npm run dev       # 监听构建
npm run build     # TypeScript 检查 + 生产构建
npm test          # 解析器和阅读视图DOM测试
npm run test:corpus  # 只读验证真实100篇范文
npm run verify    # 依次执行构建和全部测试
```

真实语料测试默认从工程的 `../../knowledge-vault` 查找仓库，也可指定：

```bash
KNOWLEDGE_VAULT=/path/to/knowledge-vault npm run test:corpus
```

## 构建与部署

```bash
npm run deploy
```

部署目标默认为：

```text
$HOME/Documents/knowledge-vault/.obsidian/plugins/obsidian-essay-formatter/
```

可通过 `VAULT_HOME` 覆盖仓库路径。部署只复制：

- `main.js`
- `manifest.json`
- `styles.css`

不会复制 `node_modules`，也不会覆盖插件自己的 `data.json`。更新部署后，在 Obsidian“设置 → 第三方插件”中将“热点范文排版”关闭再开启，即可加载新版本，无需重启应用。

## 样式调整

第一版的字体、字号、行距和颜色统一位于 `styles.css`，所有类名和 CSS 变量均使用 `oe-essay`／`obsidian-essay-formatter` 前缀，避免影响其他笔记和插件。

## 限制

- 排版效果仅在安装并启用插件的 Obsidian 阅读模式中显示；编辑模式和其他 Markdown 软件保持原始文本。
- 当前针对“一个H3标题 + 普通段落”的固定范文结构；不支持区域内嵌代码块、列表等复杂块结构。
- 本机目标环境为 Obsidian 1.15.1；未声明对旧版本的兼容。
- PDF 导出效果未纳入第一版自动测试范围。
- 本项目是本地工程，不包含自动发布、推送或社区市场提交功能。
