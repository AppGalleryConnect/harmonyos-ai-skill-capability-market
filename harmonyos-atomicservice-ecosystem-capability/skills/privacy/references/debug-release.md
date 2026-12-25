# 隐私接入的 Debug 与发布验证

## 明确目标与地址类型

用户已说明调试或发布目标时直接复用；未明确时主动询问。下列地址用途不同，不能用一个校验规则替代全部场景：

| 内容 | 用途与约束 |
| --- | --- |
| HarmonyOS开发者中心 生成的协议链接 | 用于核验真实云侧协议，按[云侧链接规则](cloud-setup.md)检查当前元服务归属、前缀与实际内容 |
| 开发者隐私政策 HTTPS 地址 | 用于 Debug 预置或真实隐私声明，核对实际内容与用途，不强制使用 HarmonyOS开发者中心 协议链接前缀 |
| uni-app Debug 占位地址 | 仅本机链路验证可用 https://www.example.com/，不代表真实协议、云侧托管或正式发布准备完成 |

## 原生 ASCF 与 Taro 本地 Debug

1. 按完整流程核对必要 HarmonyOS开发者中心 配置与具体权限清单后，再处理本地预置；缺少真实协议链接或权限信息时，按云侧资料报告缺项。
2. 主动询问尚缺的真实隐私政策 HTTPS 地址，以及实际需要的用户协议地址。用户已给出的有效地址直接复用，不机械重复索取。
3. 缺少真实隐私政策地址或地址无效时，不以示例域名替代，说明获取/部署真实协议的步骤，暂停依赖地址的 metadata 写入与后续安装验证。
4. 在原生或 Taro 壳工程实际入口模块的 module.metadata 中按需合入下列字段，保留原有配置。

## uni-app 本地 Debug 例外

尚未正式接入隐私托管或云侧未配置完成时，可先在 harmony-mp-configs/entry/src/main/module.json5 预置 metadata，验证本机隐私弹框链路。必须向用户明确说明这一能力，而不是因没有真实链接反复索取或停止全部 Debug 工作。

用户缺少真实 HTTPS 地址时，可暂填 https://www.example.com/，明确“仅为本地 Debug 占位内容，正式使用前需换为真实协议并完成正式云侧配置”。该例外不表示正式接入已完成，也不允许在未同意隐私协议时启动敏感业务。

## metadata 增量示例

以下对象合入实际 module.metadata，不能替换整个 module。URL 为说明性占位符，执行前按上方场景规则替换。

```json
{
  "module": {
    "metadata": [
      { "name": "appgallery_privacy_hosted", "value": "1" },
      {
        "name": "appgallery_privacy_link_privacy_statement",
        "value": "<实际隐私政策HTTPS地址>"
      },
      {
        "name": "appgallery_privacy_link_user_agreement",
        "value": "<按需配置的用户协议HTTPS地址>"
      }
    ]
  }
}
```

隐私政策字段按调试要求配置；用户协议字段仅在业务实际需要时添加，不将缺少可选用户协议当作全部接入阻塞。多用户协议的资源与字段只有明确需要时再按当前官方格式扩展，不复制不存在的资源文件。

## 发布前核对

- 移除仅用于 Debug 的 appgallery_privacy_* 预置字段，正式隐私托管以真实 HarmonyOS开发者中心 配置为准，不将占位协议作为发布材料。
- 检查实际隐私政策、用户协议、设备权限调用协议、工程权限、使用理由及真实业务行为一致；权限/数据用途变化后重新核对。
- 发布签名由用户手动配置，签名核验按[元服务签名](../../../references/signing.md)执行，不用调试签名代替。
- 编译通过、弹框出现、用户同意、敏感业务是否正确放行与发布材料是否齐备分别报告，不能相互替代。

开发调试与字段含义参考[未上架应用接入隐私管理服务](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/store-privacy)。
