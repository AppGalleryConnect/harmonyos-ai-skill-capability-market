# 构建前签名检查

1. 确认本次构建的工程、product 和调试或发布模式。原生 ASCF 与 Taro 检查实际构建的 ASCF 工程，在 build-profile.json5 中核对当前 product 引用的 signingConfig 是否存在、是否对应本次构建。uni-app 检查 manifest.json 中 mp-harmony.distribute 的签名配置。
2. 签名配置缺失、引用无效或与构建目标不匹配时，暂停编译，说明具体缺项，由开发者在 IDE 中手动完成关联和签名配置。开发者完成后重新检查，通过后继续原构建步骤。
3. 只读核验当前工程。无需输出私钥、口令或证书内容。技能不生成签名、不代改配置，也不从其他工程复制签名材料。
