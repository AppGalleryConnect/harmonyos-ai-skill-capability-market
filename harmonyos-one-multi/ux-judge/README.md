# ux-judge

独立的多模态 UX 判定 Skill：接收截图、布局树和检查要求，验证用户问题，也可选择内置 Health 检查。通过显式证据绑定、预处理和统一并发调用模型，输出可追溯的结构化结果。

## 使用场景

| 场景 | 输入与检查范围 |
|---|---|
| **用户问题验证** | 提供页面证据、检查点与预期，验证指定问题 |
| **页面 Health 检查** | 根据页面场景与已有证据，选择内置 UX-H-01～06 检查 |
| **组合检查** | 使用同一组页面证据，同时进行用户问题验证与适用的 Health 检查 |
| **已有证据重判** | 复用已采集的截图、布局树，在规则或模型调整后重新判定 |

本 Skill 不操作设备、不导航页面、不生成测试用例。证据由调用方采集；Health 通过输入明确选择，不会默认运行全部规则，也不会自动补采缺失证据。

## 技术架构与核心设计

![UX Judge 架构：检查定义、预处理、并发判定与结果](docs/architecture.svg)

### 检查定义：用户问题与内置 Health

用户问题通过自定义检查项提供检查点、预期及判据；Health 使用内置规则。两者统一写入 `case.json` 的 `detectionItems`，可在同一 Case 内组合，也可分为独立 Cases。

| 内置规则 | 检查内容 |
|---|---|
| UX-H-01 | 页面留白 |
| UX-H-02 | 上下滑动区域 |
| UX-H-03 | 大图大字与页面布局 |
| UX-H-04 | 键盘遮挡输入框 |
| UX-H-05 | 弹出框遮挡 |
| UX-H-06 | 页面重叠遮挡 |

### 预处理：减少输入量，明确证据含义

| 处理 | 当前实现 |
|---|---|
| **图片压缩** | 保持比例，最长边不超过 1200px，JPEG 质量 80；记录原始与发送尺寸 |
| **布局精简** | 提取可见节点的类型、文本、坐标、可点击与可滚动等属性，最多 400 个节点 |
| **单位统一** | 使用实测 density 为 vp 判据附注 px 换算；缺失时明确限制，不猜测密度 |
| **证据组织** | 按检查项的角色绑定采集点，组合对应截图、布局树、设备状态与场景说明 |

证据使用 `capture_id` 显式关联，例如滚动前与滚动后分别绑定不同采集点，不依赖文件名推断。脚本在模型调用前检查引用及文件完整性；关联正确不等于操作真实发生，调用方仍须保证证据真实性。详见 [显式证据契约](references/explicit-evidence.md)。

### 并发判定：统一限制模型请求

跨 Case、跨检查项共用一个 LLM 请求并发上限，默认 **8**，重试和重判也受该上限约束。支持单 Case、整个 Run、指定 Case 集合，便于执行引擎按页面组完成采证后立即提交判定。

全局原则与各规则提示词分别由 Markdown 维护；脚本组合检测标准、设备信息和预处理后的证据，构造实际模型请求。详见 [提示词维护](references/prompt-maintenance.md)。

### 判定结果：结构化输出与证据追溯

每个检查项输出结论、问题和证据理由，脚本执行结果审计，并在满足条件时重判。保留真实请求、图片引用、模型原始返回、耗时及 Token，便于复查。

单 Case 输出采用 `ux-judge.result/v1`，调用方按 [输出 Schema](references/result.schema.json) 接入，并保留原始结果。调用方的 AI 复核、真实问题对比和召回率统计属于上层流程。

## 快速使用

### 1. 安装与配置模型

在项目目录安装：

```bash
git clone https://gitcode.com/harmonytest/ux-judge.git .opencode/skills/ux-judge
cd .opencode/skills/ux-judge
python -m pip install requests Pillow PyYAML
```

复制 `config.example.yaml` 为本地 `config.yaml`，填写支持图片输入的 OpenAI 兼容模型：

```yaml
execute_model:
  name: "your-vision-model"
  base_url: "https://your-endpoint/v1"
  api_key: "your-api-key"
```

```bash
python assets/hypium/llm_judge.py --check-config --config config.yaml
```

密钥只保存在本地，不提交到仓库。完整配置查找顺序见 [SKILL.md](SKILL.md)。

### 2. 准备证据包

```text
<run_dir>/
└── cases/
    └── case-a/
        ├── case.json        # 检查定义、采集点与证据角色绑定
        ├── captures.json    # 实际截图、布局树及设备状态
        ├── screenshots/
        └── layout-trees/
```

`case.json` 必须声明 `ux-judge.evidence/v1`；`captures.json` 的 `capture_id` 对应所声明采集点。参考 [输入 Schema](references/evidence.schema.json)、[输入示例](references/explicit-evidence-example.json) 与 [完整使用说明](SKILL.md)。

先执行零模型输入校验：

```bash
python assets/hypium/llm_judge.py --case-dir <case_dir> --check-input
```

### 3. 执行判定

```bash
# 单个 Case
python assets/hypium/llm_judge.py --case-dir <case_dir> --config config.yaml

# 整个 Run，统一限制同时请求数
python assets/hypium/llm_judge.py --run-dir <run_dir> --config config.yaml --concurrency 8

# 仅判定当前页面组中的 Cases
python assets/hypium/llm_judge.py --run-dir <run_dir> --cases case-a case-b --config config.yaml

# 忽略既有判定，强制重判
python assets/hypium/llm_judge.py --case-dir <case_dir> --config config.yaml --rejudge
```

默认复用已有合法判定；修改规则或模型后需重新调用模型时，使用 `--rejudge`。

主要输出：

```text
<case_dir>/
├── requests/               # 实际发送的提示词、图片与布局证据记录
├── responses/              # 模型原始返回
├── judgments/<itemId>.json # 各检查项判定
└── result.json             # Case 汇总结果

<run_dir>/03-ux-health-report.json  # Run 级汇总
```

Run 级报告适用于标准 `<run_dir>/cases/<case_dir>` 结构；独立目录也可完成单 Case 判定。

## 开发与验证

```bash
python assets/hypium/test_llm_judge_parse.py
python -m unittest discover -s tests -v
```

规则配置位于 `assets/hypium/ux_judge_prompts.json`，提示词位于 `assets/hypium/prompts/`。修改判定标准时，同步相关规则说明与测试。输入、输出及命令的完整约定以 [SKILL.md](SKILL.md) 和引用的 Schema 为准。
