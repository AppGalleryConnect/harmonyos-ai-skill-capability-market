# Agent Framework Kit 元服务开发经验

> 本文档介绍 Agent Framework Kit 在鸿蒙元服务（Atomic Service）中的使用经验和限制说明。

## 元服务重要提示

✅ **鸿蒙元服务完全支持 Agent Framework Kit**（从 API 6.0.1(21) 开始）

所有主要 API 在元服务中均可使用，无需特殊适配。

## API 兼容性总览

### 元服务支持情况

| API | 元服务支持版本 | 说明 |
|-----|--------------|------|
| FunctionComponent | API 11+ | 功能组件，完全支持 |
| FunctionController | API 11+ | 组件控制器，完全支持 |
| isAgentSupport() | API 11+ | 查询 Agent 支持状态，完全支持 |
| on/off 事件 | API 11+ | 对话框事件监听，完全支持 |
| BaseOptions | API 11+ | 基础配置选项，完全支持 |
| FunctionOptions | API 11+ | 功能组件选项，完全支持 |
| ButtonType | API 11+ | 按钮类型枚举，完全支持 |

### 权限要求

Agent Framework Kit 在元服务中使用时，**不需要特殊权限**。

但需要注意：
- 智能体调用需要用户在小艺界面同意隐私协议
- 需要设备上登录华为账号
- 需要设备联网

## 可用 API 清单

### 1. FunctionComponent - 功能组件

```typescript
import { FunctionComponent } from '@kit.AgentFrameworkKit';
import { BusinessError } from '@kit.BasicServicesKit';

FunctionComponent({
  agentId: string,           // 必填：Agent ID，1-64个字符
  onError: ErrorCallback,      // 必填：错误回调函数
  options?: FunctionOptions,   // 可选：组件配置选项
  controller?: FunctionController // 可选：组件控制器
})
```

**参数说明**：
- `agentId`：Agent 的唯一标识，创建智能体时从小艺智能体平台获取
- `onError`：错误回调函数，接收 BusinessError 对象
- `options`：初始化可选参数（见下方）
- `controller`：组件控制器，用于事件监听和状态管理

**注意事项**：
- 组件的所有参数均为初始化配置项，仅在组件实例化时生效
- 运行过程中修改参数值无法实现动态更新
- 若需调整参数请重新初始化组件

### 2. isAgentSupport() - 查询支持状态

```typescript
import { FunctionController } from '@kit.AgentFrameworkKit';
import { common } from '@kit.AbilityKit';

private controller: FunctionController = new FunctionController();
let context = this.getUIContext()?.getHostContext() as common.UIAbilityContext;
let agentId = 'agentproxy65481da1fa2293a8482d45';

let isSupported = await controller.isAgentSupport(context, agentId);
```

**返回值**：
- `true`：agentId 有效且 Agent 功能支持
- `false`：agentId 无效或者 Agent 功能不支持

**错误码**：
| 错误码ID | 错误信息 | 处理方法 |
|---------|---------|---------|
| 1022400010 | Parameter error | 检查输入参数是否符合要求 |
| 1022400011 | Privacy agreement not accepted | 提示用户在小艺界面同意隐私协议 |
| 1022400012 | HUAWEI ID not signed in | 提示用户重新登录华为账号 |
| 1022400013 | Internet error | 检查网络连接后重新尝试 |
| 1022400014 | Internal error | 建议下载最新版小艺 app |

### 3. 事件监听

```typescript
import { FunctionController } from '@kit.AgentFrameworkKit';

// 监听对话框打开事件
controller?.on('agentDialogOpened', this.onAgentOpenedCallback);

// 监听对话框关闭事件
controller?.on('agentDialogClosed', this.onAgentClosedCallback);

// 取消监听（组件销毁时）
aboutToDisappear() {
  this.controller?.off('agentDialogOpened');
  this.controller?.off('agentDialogClosed');
}

// 回调函数定义
onAgentOpenedCallback = () => {
  // 对话框已打开
};

onAgentClosedCallback = () => {
  // 对话框已关闭
};
```

**可用事件类型**：
- `agentDialogOpened`：智能体对话框打开时触发
- `agentDialogClosed`：智能体对话框关闭时触发

### 4. ButtonType - 按钮类型枚举

```typescript
import { ButtonType } from '@kit.AgentFrameworkKit';

ButtonType.CIRCLE             // 0：圆形按钮，无标题时显示
ButtonType.CAPSULE            // 1：胶囊按钮，有标题时默认类型
ButtonType.ICON_ABOVE_TITLE   // 2：图标在上、标题在下的胶囊按钮
```

**按钮类型说明**：
- **CIRCLE**：圆形按钮，无标题
  - iconSize 默认值为 24
- **CAPSULE**：胶囊按钮，带标题
  - iconSize 默认值为 20
  - isShowShadow 仅在此类型下有效
  - 字体倍数小于 1.75 倍时显示为胶囊按钮
  - 字体倍数大于等于 1.75 倍时显示为矩形倒角按钮
- **ICON_ABOVE_TITLE**：图标与标题为上下结构的胶囊按钮
  - 起始版本：API 12

### 5. BaseOptions - 基础配置选项

```typescript
interface BaseOptions {
  title?: string;           // 组件标题，默认为空
  titleFontSize?: number;   // 标题字体大小，范围[14, 16]，默认 16
  iconSize?: number;       // 图标大小，范围[16, 24]
  iconColors?: ResourceColor[]; // 图标颜色，当前仅支持一种颜色
}
```

**参数详细说明**：
- `title`：表示 AgentFramework 组件的标题
  - ButtonType.CIRCLE 时体现
  - 当前只显示指定大小，宽度超过 8 个中文字符会进行省略
  - 字体大于 1.75 倍时默认最大显示两行
- `titleFontSize`：组件标题的字体大小
  - 取值范围：[14, 16]
  - 超出范围取默认值 16
- `iconSize`：表示组件图标的大小
  - 取值范围：[16, 24]
  - ButtonType.CIRCLE 时默认值为 24
  - ButtonType.CAPSULE 时默认值为 20
  - 超出范围取默认值
- `iconColors`：表示图标颜色
  - 当前仅支持设置一种颜色
  - 不设置时为默认渐变色图标

### 6. FunctionOptions - 功能组件选项

```typescript
interface FunctionOptions extends BaseOptions {
  queryText?: string;       // 初始查询文本，默认为空
  controlSize?: ControlSize; // 按钮大小，默认 ControlSize.NORMAL
  buttonType?: ButtonType;   // 按钮类型
  isShowShadow?: boolean;    // 是否显示阴影，默认 false
  backgroundColor?: ResourceColor; // 背景颜色
  titleColors?: ResourceColor[]; // 标题颜色，最多两种
}
```

**参数详细说明**：
- `queryText`：使用功能组件的初始查询文本
  - 会在用户点击组件时自动发送给 Agent
  - queryText 为空时，组件显示默认提示
- `controlSize`：功能组件按钮大小
  - NORMAL：普通大小（默认）
  - SMALL：小尺寸
  - LARGE：大尺寸
- `isShowShadow`：是否显示按钮阴影
  - 仅在 ButtonType.CAPSULE 时有效
  - true：显示阴影
  - false：不显示阴影
- `backgroundColor`：显示背景板时的组件背景颜色
  - 默认值为 sys.color.comp_background_tertiary 背景色
- `titleColors`：功能组件带文本时的文本颜色
  - 当前最多仅支持设置两种颜色
  - 设置两种颜色时为渐变色
  - 设置一种颜色时为设置颜色
  - 不设置时为默认渐变色文本

## 元服务开发建议

### 1. Agent 获取流程

1. 在小艺开放平台创建智能体
2. 获取 agentId（创建智能体时在小艺智能体配置页面的网址链接中获取）
3. 将智能体关联到元服务应用
4. 确保设备在中国境内（港澳台除外）
5. 确保设备已登录华为账号
6. 确保设备联网

### 2. 组件初始化建议

```typescript
// 推荐的使用方式
private controller: FunctionController = new FunctionController();
private agentId: string = 'agentproxy65481da1fa2293a8482d45';

aboutToAppear() {
  // 可选：先检查支持状态
  this.checkAgentSupport();
  // 初始化事件监听
  this.initEventListeners();
}

async checkAgentSupport() {
  try {
    let context = this.getUIContext()?.getHostContext() as common.UIAbilityContext;
    let isSupported = await this.controller.isAgentSupport(context, this.agentId);
    // 根据支持状态决定是否显示组件
    this.isAgentSupport = isSupported;
  } catch (err) {
    hilog.error(0x0001, 'AgentExample', `err code: ${err.code}, message: ${err.message}`);
  }
}

initEventListeners() {
  this.controller?.on('agentDialogOpened', this.onAgentOpenedCallback);
  this.controller?.on('agentDialogClosed', this.onAgentClosedCallback);
}

aboutToDisappear() {
  // 清理事件监听
  this.controller?.off('agentDialogOpened');
  this.controller?.off('agentDialogClosed');
}

build() {
  Column() {
    if (this.isAgentSupport) {
      FunctionComponent({
        agentId: this.agentId,
        onError: (err: BusinessError) => {
          hilog.error(0x0001, 'AgentExample', `err: ${JSON.stringify(err)}, message: ${err.message}`);
        },
        options: {
          title: '智能助手',
          queryText: '你好，请帮我解答问题',
          buttonType: ButtonType.CAPSULE,
          isShowShadow: true
        },
        controller: this.controller
      })
    }
  }
}
```

### 3. 错误处理建议

```typescript
// 完整的错误处理示例
private handleComponentError = (err: BusinessError) => {
  let errorMsg = '';
  let userMsg = '';

  switch (err.code) {
    case 1022400010:
      errorMsg = '参数错误';
      userMsg = '请检查 Agent ID 格式是否正确';
      break;
    case 1022400011:
      errorMsg = '隐私协议未授权';
      userMsg = '请在小艺界面同意隐私协议';
      break;
    case 1022400012:
      errorMsg = '未登录华为账号';
      userMsg = '请登录华为账号后重试';
      break;
    case 1022400013:
      errorMsg = '网络错误';
      userMsg = '请检查网络连接后重试';
      break;
    case 1022400014:
      errorMsg = '内部错误';
      userMsg = '请确保使用最新版小艺应用';
      break;
    default:
      errorMsg = `未知错误：${err.code}`;
      userMsg = '请稍后重试';
  }

  hilog.error(0x0001, 'AgentError', `${errorMsg}, message: ${err.message}`);
  // 在 UI 中显示用户友好的错误消息
};
```

### 4. 样式配置建议

```typescript
// 不同场景的样式配置示例

// 场景 1：简洁的圆形入口按钮
FunctionComponent({
  agentId: this.agentId,
  onError: this.handleError,
  options: {
    buttonType: ButtonType.CIRCLE,
    iconSize: 24
  }
})

// 场景 2：带标题的胶囊按钮
FunctionComponent({
  agentId: this.agentId,
  onError: this.handleError,
  options: {
    title: '智能创建',
    queryText: '创建一个新的模式',
    buttonType: ButtonType.CAPSULE,
    isShowShadow: true,
    titleFontSize: 16
  }
})

// 场景 3：图标在上标题在下的按钮
FunctionComponent({
  agentId: this.agentId,
  onError: this.handleError,
  options: {
    title: '智能助手',
    queryText: '帮我写一段代码',
    buttonType: ButtonType.ICON_ABOVE_TITLE,
    controlSize: ControlSize.NORMAL
  }
})

// 场景 4：自定义颜色样式
FunctionComponent({
  agentId: this.agentId,
  onError: this.handleError,
  options: {
    title: '智能助手',
    titleColors: ['#007DFF', '#0052D9'],
    iconColors: ['#007DFF'],
    backgroundColor: '#FFFFFF',
    buttonType: ButtonType.CAPSULE,
    isShowShadow: true
  }
})
```

## Demo 文件清单

以下 demo 文件已创建并添加到 Index.ets：

| 文件名 | 场景描述 |
|--------|---------|
| agent-framework-kit-basic.ets | 基础用法 - 展示 FunctionComponent 的基本使用方法 |
| agent-framework-kit-button-style.ets | 按钮样式 - 展示不同按钮类型和样式配置 |
| agent-framework-kit-events.ets | 事件监听 - 展示如何监听智能体对话框打开和关闭事件 |
| agent-framework-kit-error-handling.ets | 错误处理 - 展示各种错误场景和处理方法 |

## 编译注意事项

由于项目中的 hvigor 配置问题，建议：

1. 使用正确的项目配置文件
2. 确保项目结构符合 hvigor 要求
3. 如果遇到配置错误，可能需要使用 DevEco Studio 的项目升级工具

## 经验总结

1. **API 完全兼容**：Agent Framework Kit 的所有主要 API 在元服务中均可用，无需特殊处理。

2. **无权限要求**：与其他 Kit 不同，Agent Framework Kit 不需要特殊权限。

3. **环境依赖**：使用 Agent Framework Kit 需要用户在小艺开放平台创建智能体，并关联到元服务应用。

4. **设备限制**：仅支持 Phone 和 Tablet 设备，不支持模拟器。

5. **地域限制**：仅适用于中国境内（港澳台除外）。

6. **状态管理**：组件参数为初始化配置，运行时修改无效，需要重新初始化组件来更新参数。

7. **事件清理**：在组件销毁时务必取消事件监听，避免内存泄漏。
