# 提示词维护

运行时提示词分为全局规则和检测项规则：

```text
assets/hypium/
├── ux_judge_prompts.json       # 检测项配置及提示词文件引用
├── prompts/
│   ├── system.md               # 全局角色、判定原则和输出约束
│   ├── UX-H-01.md              # 页面留白
│   ├── UX-H-02.md              # 滚动区域
│   ├── UX-H-03.md              # 大图大字和排版
│   ├── UX-H-04.md              # 键盘遮挡
│   ├── UX-H-05.md              # 弹出框遮挡
│   └── UX-H-06.md              # 页面重叠遮挡
└── llm_judge.py                # 加载、运行时上下文及模型请求
```

JSON 中每个检测项通过 `prompt_file` 引用正文，例如：

```json
{
  "id": "UX-H-01",
  "name": "页面留白检查",
  "uses_layout_tree": true,
  "prompt_file": "prompts/UX-H-01.md"
}
```

路径相对于所选 JSON 文件解析，与执行命令的工作目录无关。加载器按 UTF-8 原样读取正文，不添加 Markdown 标题、不裁剪空白；文件缺失或为空会报错。一个检测项不能同时定义 `prompt` 和 `prompt_file`。自定义 JSON 库仍可使用内联 `prompt`；case.json 的自定义检测项输入保持原有契约。

修改单项判定标准时，编辑对应 `UX-H-xx.md`；修改全局原则或输出格式时，编辑 `system.md`。检测项 ID、名称、布局树开关和证据采集要求继续在 JSON 中维护。与 `assets/agent_ux_health.md` 等标准说明保持一致。

最终请求的 system 消息来自 `system.md`，user 消息由检测项正文、设备信息、截图清单、图片及压缩布局树组合而成。脚本内仍有动态消息模板和重判指令，文件拆分不改变现有判定内容及证据输入契约。

部署或复制 Skill 时保留整个目录，包括 `prompts/`。使用 `--prompts` 选择其他 JSON 时，检测项正文按该 JSON 的引用加载；全局提示词仍来自当前安装 Skill 的 `prompts/system.md`。
