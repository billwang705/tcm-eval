---
name: 模型提测申请 (Model Submission)
about: 提交开源权重、OpenAI 兼容 API 或本地 OCR 模型进入岐黄智评榜单
title: '[Model Submission] 模型名称 - 评测赛道'
labels: ['submission']
---

### 1. 申请评测赛道（勾选）
- [ ] 临床大模型总榜（L0 安全红线 + L1 基础 + L2 理法方药与扰动 + L3 多轮问诊）
- [ ] 中医古籍与手写处方 OCR 专项
- [ ] 中医药 RAG 检索组件（Embedding / Reranker）

### 2. 模型基本信息
- **模型名称与精确版本 ID**：
- **所属机构 / 开源地址（HuggingFace / ModelScope）**：
- **参数规模与开源协议**：
- **评测车道**：`纯底座` / `外挂 RAG`；思考档位：`High` / `Medium` / `Standard`
- **本地最低显存需求（如支持私有化部署）**：

### 3. 接入方式与复现说明
- **推理方式**：OpenAI 兼容 API / vLLM / 官方 OCR 推理脚本
- **温度与关键推理超参说明**：
- **是否承诺评测期间不记录/回流闭源题库用于训练**：是 / 否
