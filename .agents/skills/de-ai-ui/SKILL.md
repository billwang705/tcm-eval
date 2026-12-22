---
name: de-ai-ui
description: >-
  将 AI 生成的粗糙、廉价、塑料感 UI 页面改造为克制、精致、生产级质感的四步设计工程工作流（去 AI 味），
  已针对本项目「岐黄智评 · TCM-Eval」补充中医药评测平台专属豁免条款。
  当用户提到「去 AI 味」「视觉降噪」「精修 UI」「优化卡片/图表/文案质感」时触发。
---

# 去 AI 味 UI 优化工作流（De-AI UI Craft · TCM-Eval 适配版）

> 上游来源：[tinydesign-wq/chris-skills](https://github.com/tinydesign-wq/chris-skills)（MIT License，原作者 **吴哲轩Chris**）  
> 本项目适配：保留四步设计工程核心纪律，同时为中医药学术美学与安全评测语义增补 3 条明确豁免。

---

## 本项目专属豁免条款（优先于通用红线）

在 `岐黄智评 · TCM-Eval` 项目中执行本 Skill 时，**严禁一刀切破坏以下 3 项核心识别度**：

1. **豁免 1：OCR 错误率热力图保留语义红黄绿阶梯 + 冠军金星 `★`**
   - [OcrHeatmapView.tsx](../../../src/components/OcrHeatmapView.tsx) 为错误率与临床风险评测矩阵（非 SaaS 活跃度格子），必须保留 `绿（0%）→ 黄（警告）→ 深红（高错误率）` 语义色阶与行最优金星标记，禁止改为单色透明度阶梯。
2. **豁免 2：双主题分治（宣纸典雅风 vs 现代极客风）**
   - **`xuan`（宣纸典雅风）**：保留暖宣纸画布底色、`Noto Serif SC` 衬线标题与朱砂印章标，仅应用本 Skill 的 **8px 间距、去嵌套描边降噪、徽章色彩收敛与文案提纯**；
   - **`modern`（现代极客风）**：严格遵循 [references/design-tokens.md](./references/design-tokens.md) 的纯中性灰阶（`#F5F5F7` / `#FFFFFF` / `#F0F1F4`）、现代无衬线字体与单主色纪律。
3. **豁免 3：保留学术溯源与硬件实验口径**
   - 硬件墙钟耗时脚注（如 `RTX 4000 SFF Ada 20 GB`）、Prompt Hash、数据集版本、医学免责声明属于评测公信力刚需，不得当作“营销废话”删减。

---

## 核心四步改造流程

### Step 1：统一间距与栅格秩序（Unify Spacing）
- 强制 `8px` 基准栅格（`8 / 16 / 20 / 24 / 32px`），遵循由外向内递减节奏；
- 同排并列卡片严格等宽对齐，跨行模块左右边界对齐。

### Step 2：视觉降噪与克制层级（Visual De-noising）
- **去多余描边（禁止框套框）**：外层卡片与内嵌 KPI/筛选块优先通过「表面明度差（L0 → L1 → L2）」建立层次；弱分割线透明度控制在 `≤ 8%`（Modern 主题），拒绝层层叠叠的 1px 描边牢笼；
- **90 / 8 / 2 单主色纪律**：总榜表格中的非关键元数据标签（开源/闭源、参数量、思考档位）统一收为中性灰，将彩色视觉预算集中留给**综合分**与 **L0 安全红线告警**；
- **同心圆角阶梯**：主卡片 `16px (rounded-2xl)` → 内嵌分区 `12px (rounded-xl)` → 按钮/输入框 `8px (rounded-lg)` → 状态标签 `6px (rounded-md)`。

### Step 3：图标与图表精细化（Icons & Charts）
- 详见 [references/icons-and-charts.md](./references/icons-and-charts.md)；
- 全页 `0` 装饰性 Emoji；统一使用 `lucide-react` 并锁定 `strokeWidth={1.5}`，默认中性灰低存在感；
- ECharts 图表弱化沉重网格线，使用克制 Tooltip、清晰图例与无重叠标注。

### Step 4：文案提纯与字体排版（Copy & Typography）
- 详见 [references/copy-purification.md](./references/copy-purification.md)；
- 清理冗长“说明书式”宣传副标题与感叹号，标题收束为简短真实业务名词 + 精准数值；
- 引入 `Plus Jakarta Sans` / `Inter` + `Noto Sans SC`（宣纸风标题保留 `Noto Serif SC`）；所有数字指标、金额、表格数值强制 `font-variant-numeric: tabular-nums lining-nums`，货币符号 `¥` 弱化透明度以突出数字本身。
