# Daily News 编写与信息源规范

本文档记录 `src/data/daily/` 日报更新的内容编写标准、展示规则与信息源检索方式。

## 1. 信息源与筛选工具

- 配置文件：`scripts/zk-sources.json`（汇总了 `zkcurator` 关注的核心信息源及主流 zkVM / GitHub Releases / 密码学论坛）。
- 检索脚本：`scripts/fetch-zk-news.ts`，已注册为 `npm run news:fetch`。
- 常用命令：
  - `npm run news:fetch -- --days 7 --zk-only`
  - `npm run news:fetch -- --from YYYY-MM-DD --to YYYY-MM-DD --category paper,forum,zkvm`
  - `npm run news:fetch -- --days 3 --json`
- 推荐候选时，每条必须附带**原文要点与入选理由**（不得只列标题和链接）。
- 访问 Twitter/X 链接时优先通过 `https://api.fxtwitter.com/<user>/status/<id>` 获取完整推文或 X Article 正文。

## 2. 标题（`name`）规范

- **严格忠于原文**：JSON 中的 `name` 必须保留原始链接页面的原标题，不改写、不摘要。
- **最小消歧**：仅当原页面标题过于通用（例如 `Usage policies`）时，才在前面补充最小必要前缀（如 `OpenAI Usage policies`）。
- **页面展示截断**：前端展示通过 CSS（`line-clamp-3`）限制最多显示三行，超出部分以 `...` 省略。

## 3. `summary` 与 `notes` 分工

- **`summary` 保持简短**：控制在 1–2 句话左右，只做高度概括；**必须严格忠于所链接页面的正文内容**，不掺杂原文未提及的外部后续或延伸评论。
- **`notes` 承接细节与结论**：
  - 具体的技术指标、对生产系统的实际影响/直白结论、ZK 相关度更高的背景补充放在 `notes`。
  - **用多条短句、避免超长句**：`notes` 应拆分为多条简洁短句，保持可读性与紧凑度。
  - **与 `qas` 信息互补、避免重复**：`notes` 与 `qas` 应关注不同的信息维度，不把相同内容在两处重复展开。
  - **双新闻条目优先控制整体卡片长度**：通常情况下包含两条新闻时不写 `notes`（必要时可略微写长 `summary`）；**一旦 `summary` 写长了，就不再写 `notes`**。若确实需要写 `notes`，一般只在**第二条**合并补充，且全部 `notes` 总计不超过 3 行左右。
  - 如非必要（例如纯政策类条目），可省略 `notes`；避免无意义的编号罗列或第三方测试向量许可等琐碎脚注。

## 4. `tags` 规范

- **禁止冗余标签**：绝对不要使用 `ZK`、`ZKP`、`Security` 这类过于宽泛的标签（整个站点本身即聚焦零知识证明与密码学安全）。
- **控制单行长度**：标签应具体且精炼（通常 2–3 个短词，如 `Poseidon2`、`Cryptanalysis`、`Hash`），确保在卡片中只占一行，不换行。

## 5. `qas` 规范

- 每条日报配 `beginner`、`intermediate`、`expert` 三个层级的问答。
- 问答各语言版本（`zh`、`en`、`ja`）均应**简明扼要**、直击重点，避免大段堆砌导致卡片过长。

## 6. 公式渲染与构建验证

- 行内/块级数学公式使用 `$...$` / `$$...$$`，由 `src/utils/markdownMath.ts` 在日页面、月页面和 `QACard.astro` 中统一通过 KaTeX 渲染。
- 每次修改 `src/data/daily/` 或展示组件后，必须执行以下命令确认构建通过：
  ```bash
  ASTRO_TELEMETRY_DISABLED=1 npm run build
  ```
