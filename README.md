# 岐黄智评 · TCM-Eval

> 中医药大模型与垂域工具链开放评测平台（GitHub Pages 静态数据驱动原型）

融合了 **MedBench（临床给分点与安全红线）**、**SuperBench（双轨防刷题与方法论）**、**Artificial Analysis（能力 vs 成本/速度/私有化显存帕累托前沿）**、**LLM-Stats（基准目录与协议溯源）** 以及 **垂域工程实测热力图（中医古籍与手写处方 OCR）** 的核心设计。

## 目录结构

```text
├── .github/
│   ├── workflows/deploy.yml        # 推送 main 自动校验 JSON Schema 并部署到 GitHub Pages
│   └── ISSUE_TEMPLATE/             # 社区模型提测表单模板
├── datasets/
│   ├── README.md                   # 双轨测评集建设规范（公开验证 + 闭源防污染）
│   ├── schema/                     # 4 份严格 JSON Schema 契约
│   └── samples/                    # 临床 Rubric + 扰动样例 & 古籍 OCR 标注样例
├── public/data/                    # 前端直接消费的评测结果 JSON（替换即自动更新全站）
│   ├── clinical-leaderboard.json   # 临床大模型总榜与工程指标
│   ├── ocr-benchmark.json          # 古籍/处方分型 OCR 热力图与对数轴耗时数据
│   ├── benchmark-directory.json    # Benchmark 目录与协议溯源
│   └── bad-cases.json              # 典型临床与 OCR Bad Case 对照数据
├── scripts/validate-data.mjs       # Ajv 数据契约校验脚本
└── src/                            # Vite + React + TypeScript + Tailwind + ECharts 前端
```

## 快速开始（本地开发）

```bash
# 1. 安装依赖
npm install

# 2. 校验评测数据是否符合 JSON Schema
npm run validate:data

# 3. 启动本地开发服务器
npm run dev

# 4. 生产构建（输出到 dist/）
npm run build
```

## 一键发布到 GitHub Pages (`*.github.io`)

1. 在 `src/config/site.ts` 中修改你的平台名称与 GitHub 仓库地址。
2. 新建 GitHub 仓库（例如 `tcm-eval` 或 `username.github.io`），将本地代码推送到 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "feat: init TCM-Eval benchmark platform"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 打开 GitHub 仓库页面 → **Settings** → **Pages** → **Build and deployment** → Source 选择 **GitHub Actions**。
4. 等待 `.github/workflows/deploy.yml` 绿灯通过，即可访问你的 `https://<你的用户名>.github.io/<仓库名>/`！

## 替换为真实评测数据

当前 `public/data/*.json` 内置了完整的演示基线数据（`is_demo_data: true`）。当你用 Python 评测脚本跑出真实结果后：
1. 按 `datasets/schema/*.schema.json` 格式覆盖 `public/data/` 下对应 JSON，并将 `meta.is_demo_data` 设为 `false`；
2. 本地执行 `npm run validate:data` 确认全部 `[PASS]`；
3. `git push` 后，网站排行榜、宣纸风 OCR 热力图、对数轴帕累托图将自动刷新，并可在网页上点击 **导出高清 PNG** 直接生成宣传长图。
