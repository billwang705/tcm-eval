# 岐黄智评 · TCM-Eval

> 中医药大模型与垂域工具链开放评测平台（GitHub Pages 静态数据驱动版 · V0.2 预览版）

围绕中医药科研人员、临床医生与 AI 工程师的**选模型、查依据、看差异**三项核心需求建设，涵盖临床辨证推理、中药用药安全专项、古籍与手写处方分型 OCR、工程成本/吞吐/本地显存效能分析及基准协议目录。

## 目录结构

```text
├── .github/
│   ├── workflows/deploy.yml        # 推送 main 自动校验 JSON Schema 与计算口径并部署到 GitHub Pages
│   └── ISSUE_TEMPLATE/             # 社区模型提测表单模板
├── datasets/
│   ├── README.md                   # 双轨测评集建设规范（公开子集 + 隐藏防污染子集）
│   ├── schema/                     # 4 份 JSON Schema 数据契约
│   └── samples/                    # 临床 Rubric + 扰动公开样例 & 古籍 OCR 标注样例
├── public/data/                    # 前端直接消费的静态评测 JSON 数据
│   ├── clinical-leaderboard.json   # 临床大模型排行榜、安全专项状态与工程指标
│   ├── ocr-benchmark.json          # 古籍/处方分型 OCR 错误率热力图与单页耗时数据
│   ├── benchmark-directory.json    # 基准目录、分单位规模、公开/隐藏比例与协议说明
│   └── bad-cases.json              # 临床与 OCR 错误案例对照数据
├── scripts/validate-data.mjs       # Ajv Schema 校验 + 权重合计/范围/缺失值/总分偏差审计脚本
└── src/                            # Vite + React + TypeScript + Tailwind CSS + ECharts 前端
```

## 快速开始（本地开发）

```bash
# 1. 安装依赖
npm install

# 2. 校验评测数据契约、权重合计、缺失值规范与计算偏差
npm run validate:data

# 3. 运行回归测试（覆盖混合来源阻断、缺失值雷达图、筛选对比作用域与动态目录状态）
npm test

# 4. 启动本地开发服务器
npm run dev

# 5. 生产构建（输出到 dist/，兼容根路径与 /tcm-eval/ 子路径）
npm run build
```

## 数据状态标识与替换为真实评测数据（开发者指引）

> 注：为避免误导前台访问者，所有数据替换说明统一维护在本 `README.md` 与 `datasets/README.md` 中，不在前台页面展示开发者配置口令。

当前 `public/data/*.json` 内置的数据均为**平台预览版模拟演示数据**（`meta.is_demo_data: true`，各条目 `source_type: "demo"`），仅用于演示评测维度与交互体验，不代表相关模型的真实表现。

当完成真实受控评测并准备更新或混合接入数据时，请遵循以下规范：

1. **明确区分数据来源（`source_type`）**
   - `"demo"`：模拟演示数据（预览版占位，单独导出图片时强制保留演示数据标识）
   - `"measured"`：本平台受控环境独立实测结果
   - `"third_party"`：第三方独立复现结果
   - `"vendor"`：模型厂商提交结果
   - `"paper"`：公开学术论文或技术报告引用值
   - 若同一榜单内存在混合来源，请将 `meta.data_status` 设为 `"mixed"`，并在每条模型记录上如实填写 `source_type`；全部切换为正式实测后，再将 `meta.is_demo_data` 设为 `false`、`meta.data_status` 设为 `"measured"`。

2. **统一总分计算与取整规则**
   - 本平台按权重生成的综合得分（如临床榜五维加权分），必须**使用原始未舍入分项精度（`raw_scores` 或逐题聚合原始值）完成加权求和，仅在最终展示字段统一四舍五入保留 1 位小数**。
   - OCR 专项须在 `meta.aggregation_formula` 中明确唯一汇总口径（默认 `"category_macro_mean"` 分型等权宏平均 `100 - 各版面错误率算术均值`；可选 `"page_weighted_mean"` 按页加权平均，或提供分型总字数/总实体数分母后采用 `"char_micro_mean"` 按字符微平均）。校验脚本严格按唯一声明公式核验，不允许多个公式任一接近即放行。
   - 校验脚本按**单条记录来源优先**判定：即使文件整体处于混合过渡期（`is_demo_data: true` 或 `data_status: "mixed"`），只要单条记录为平台实测（`source_type: "measured"`）或采用 `"raw_weighted"`，任何计算不一致或缺项均直接阻断校验（返回非零退出码）；外部报告值（`"external_reported"`）须附 `external_source_note` 说明来源与核验情况；模拟预设值（`"demo_preset"`）仅允许用于 `"demo"` 记录并输出可追溯偏差告警。

3. **严格处理缺失值与部署模式**
   - 缺失或未评测指标一律填 `null`（安全状态填 `"untested"`），前端自动显示「未提供」或「未评测」，**严禁使用 `0` 填补缺失值**。
   - 本地显存（`min_vram_gb`）须配合 `deployment_mode` 区分三种状态：
     - `deployment_mode: "api_only"` 且 `min_vram_gb: null` → 前端显示 **「仅 API」**
     - `deployment_mode: "local"`（或 `"hybrid"`）且 `min_vram_gb: null` → 前端显示 **「显存未知」**
     - `min_vram_gb: 0` → 前端显示 **「0 GB（纯 CPU / 零显存）」**

4. **本地校验与部署发布**
   - 更新 `public/data/*.json` 后，务必运行 `npm run validate:data` 与 `npm run build` 检查通过。
   - 仓库配置了 `.github/workflows/deploy.yml`，推送 `main` 分支会自动触发 GitHub Pages 构建发布；在未完成真实数据授权核验与负责人确认前，请勿直接推送覆盖线上主分支。
