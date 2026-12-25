# Taro 元服务账号登录

## 修改位置

在现有 Taro 页面或应用入口中接入，保留 React/Vue 生命周期、已有布局和其他平台逻辑。使用项目已有的 @tarojs/taro 导入，不直接改 ascf-project/ascf/ascf_src 或 rawfile。

## 接入步骤

1. 按[登录工作流](workflow.md)核对隐私同意、真实元服务身份、签名及账号配置。不要求配置 Client ID，不向壳工程新增 client_id。
2. 在 process.env.TARO_ENV === 'ascf' 分支调用 Taro.login({ success, fail, complete })；其他目标保留已有实现，不注入鸿蒙专属登录或后端占位逻辑。
3. 读取实际返回字段。项目类型未覆盖 ASCF 的 openID、unionID 等字段时，按平台插件定义添加局部类型扩展，并核对运行时结果；不能只通过断言就认为字段存在。
4. 用脱敏状态反馈“已关联/未关联”和错误，保留已有重试入口，不长期记录完整返回对象。
5. 明确要求后端联调时，用 Taro.request 提交原始 code，沿用已有接口契约；不使用 Taro.fetch 或在客户端实现真实华为凭证交换。

## 验证

从 Taro 根按项目包管理器执行 build:ascf、dev:ascf，检查最新源码已进入生成产物；按需要执行 run:ascf 并验证真实登录状态。签名缺失或指纹错误按[公共签名流程](../../../references/signing.md)及云侧证书登记分别检查，不重新转换工程。

客户端字段验证与服务端登录态验证分别报告，mock 只证明模拟契约。

## 代码示例

读取[本场景华为账号登录示例](../examples/taro.md)，将客户端登录回调合入现有账号入口。
