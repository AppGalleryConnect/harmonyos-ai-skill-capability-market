## 三、打包上架

打包上架前需按以下顺序检查：

1. **检查应用包名**：确认 `manifest.json` 中已配置 `bundleName`（详见第五节）
2. **检查发布签名**：核对 `manifest.json` 中的 `mp-harmony.distribute.signingConfigs.release`。缺失或无效时，提示用户手动配置发布证书与 Profile，等待完成并重新核验后再打包；不调用 `devecocli signature generate` 生成发布签名。
3. **调用工具**：发布打包调用 `build_package` 工具，参数为 `mp-harmony, release`。**禁止自行寻找其他工具运行**

### 3.1 禁止操作

- 签名衔接时允许定向读取已确认中间工程的 `build-profile.json5`，按[签名衔接](signing.md)接收 CLI 生成结果；元服务签名最终以 manifest.json 为准，不递归查找证书材料或改写其他中间配置。
- `harmony-mp-configs/entry/src/main/module.json5`：宿主维护完整 entry 模板并写入 `metadata.client_id`；**允许 Agent 增量修改**（如 `module.requestPermissions` 权限声明），**禁止整体重写**、**禁止删减/改动宿主写入的字段**（`metadata.client_id`、`name`、`type`、`description` 等）
- **禁止** bash 手动执行 HBuilderX cli；构建**仅**调用 `build_package`
- **禁止** bash 跑 `hvigor`/`hvigorw`/`ascf build`/`assembleHap`

### 3.2 成功标准

- `build_package` 返回成功
- 日志含「运行包制作成功」/ 已生成近期 `.hap`

---

