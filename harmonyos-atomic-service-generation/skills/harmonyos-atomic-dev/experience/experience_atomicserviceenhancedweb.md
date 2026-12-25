# AtomicServiceEnhancedWeb 组件开发经验

## 组件概述

AtomicServiceEnhancedWeb 是为元服务（Atomic Service）优化的轻量级 Web 容器组件，用于在元服务中嵌入网页内容。与 ArkWeb 组件相比，AtomicServiceEnhancedWeb 不需要注入 ASCF 框架即可运行，更适合元服务的轻量级特性。

## 环境配置

### 依赖配置

在 `entry/oh-package.json5` 中添加依赖：

```json5
"dependencies": {
  "@atomicservice/ascfapi": "^1.0.12"
}
```

在 `entry/module.json5` 中添加网络权限：

```json5
"requestPermissions": [
  {
    "name": "ohos.permission.INTERNET"
  }
]
```

在 `hvigor/hvigor-config.json5` 中添加依赖：

```json5
"dependencies": {
  "@atomicservice/ascf-toolkit-hvigor-plugin": "~1.0.8-alpha.0 ||~1.0.8-beta.0 || ~1.0.8"
}
```

在 `hvigorfile.ts` 中添加插件配置：

```typescript
import { appTasks } from '@ohos/hvigor-ohos-plugin';
import { ascfHspPlugin } from '@atomicservice/ascf-toolkit-hvigor-plugin';
export default {
  system: appTasks,
  plugins: [
    ascfHspPlugin(),
  ]
}
```

### H5 侧配置

在 H5 工程中安装 JS SDK：

```bash
npm install @atomicservice/aseweb-sdk
```

## API 兼容性

### 支持的 API

| API 类别 | 接口/属性 | 元服务支持 |
|---------|-----------|-----------|
| 基础属性 | `src` | ✅ |
| | `controller` | ✅ |
| | `navPathStack` (NavDestination 中) | ✅ |
| | `darkMode` | ✅ |
| | `forceDarkAccess` | ✅ |
| | `mixedMode` | ✅ |
| | `nestedScroll` | ✅ |
| 事件回调 | `onPageBegin` | ✅ |
| | `onPageEnd` | ✅ |
| | `onErrorReceive` | ✅ |
| | `onHttpErrorReceive` | ✅ |
| | `onProgressChange` | ✅ |
| | `onMessage` | ✅ |
| | `onLoadIntercept` | ✅ |
| | `onControllerAttached` | ✅ |
| Controller | `accessForward()` | ✅ |
| | `accessBackward()` | ✅ |
| | `accessStep(step)` | ✅ |
| | `forward()` | ✅ |
| | `backward()` | ✅ |
| | `refresh()` | ✅ |
| | `loadUrl(url)` | ✅ |
| | `getUserAgent()` | ✅ |
| | `setCustomUserAgent(ua)` | ✅ |
| | `getCustomUserAgent()` | ✅ |
| 其他 | `javaScriptAccess` | ✅ (默认 true，不可设置) |
| | `domStorageAccess` | ✅ (默认 true，不可设置) |
| | `onlineImageAccess` | ✅ (默认 true，不可设置) |
| | `imageAccess` | ✅ (默认 true，不可设置) |

### 不支持的 API

| API 类别 | 接口/属性 | 不支持原因 | 替代方案 |
|---------|-----------|-----------|---------|
| JS 交互 | `registerJavaScriptProxy` | 元服务不支持 | 通过 URL 参数、`onMessage`、路由跳转传递数据 |
| | `runJavaScript` | 元服务不支持 | 将数据写入 HTML 本地存储，H5 读取后处理 |
| 定位 | `geolocationAccess` | 元服务不支持 | H5 使用 `has.location.getLocation()` |
| | `onGeolocationShow` | 元服务不支持 | - |
| 文件选择 | `onShowFileSelector` | 元服务不支持 | H5 使用 `has.request.uploadFile()` 或 `has.photoViewPicker.select()` |
| 访问控制 | `fileAccess` | 不可自定义 | 默认 false，只读资源目录仍可访问 |
| | `onlineImageAccess` | 不可自定义 | 默认 true |
| | `imageAccess` | 不可自定义 | 默认 true |
| 历史记录 | `clearHistory` | 不支持 | 使用 `has.router.clear()` 或 `has.navPathStack.clear()` |
| 数据加载 | `loadData` | 不支持 | 将 data 写入 HTML 本地存储，使用 `loadUrl` |
| 调试 | `setWebDebuggingAccess` | 不支持 | Debug 证书默认支持 |

## 核心调用方式

### 1. 基础网页加载

```typescript
import { AtomicServiceEnhancedWeb, AtomicServiceEnhancedWebController } from '@atomicservice/ascfapi';

@ComponentV2
export struct BasicLoad {
  @Local controller: AtomicServiceEnhancedWebController = new AtomicServiceEnhancedWebController();
  @Local currentUrl: ResourceStr = $rawfile('index.html');

  build() {
    Column() {
      AtomicServiceEnhancedWeb({
        src: this.currentUrl,
        controller: this.controller,
        onPageBegin: (event) => {
          console.info('Page begin:', event.url);
        },
        onPageEnd: (event) => {
          console.info('Page end:', event.url);
        }
      })
    }
  }
}
```

### 2. 通过 URL 参数传递数据

```typescript
// ArkTS 端
@Local authorizationCode: string = '';
@Local src: ResourceStr = 'resource://rawfile/login.html';

// 登录获取 token 后
this.src = this.src + `?AuthorizationCode=${this.authorizationCode}`;

// H5 端
const params = new URLSearchParams(window.location.search);
const authCode = params.get('AuthorizationCode');
```

### 3. 控制器导航操作

```typescript
@Local controller: AtomicServiceEnhancedWebController = new AtomicServiceEnhancedWebController();

// 前进
Button('前进').onClick(() => {
  if (this.controller.accessForward()) {
    this.controller.forward();
  }
})

// 后退
Button('后退').onClick(() => {
  if (this.controller.accessBackward()) {
    this.controller.backward();
  }
})

// 刷新
Button('刷新').onClick(() => {
  this.controller.refresh();
})
```

### 4. 深色模式配置

```typescript
import { WebDarkMode, MixedMode } from '@atomicservice/ascfapi';

@Local darkMode: WebDarkMode = WebDarkMode.Auto;
@Local forceDarkAccess: boolean = false;
@Local mixedMode: MixedMode = MixedMode.None;

AtomicServiceEnhancedWeb({
  src: 'https://example.com',
  darkMode: this.darkMode,
  forceDarkAccess: this.forceDarkAccess,
  mixedMode: this.mixedMode
})
```

### 5. URL 拦截

```typescript
AtomicServiceEnhancedWeb({
  src: 'https://example.com',
  onLoadIntercept: (event) => {
    const url = event.data.getRequestUrl();
    // 拦截外部链接
    if (!url.includes('allowed-domain.com')) {
      return true; // 拦截
    }
    return false; // 放行
  }
})
```

### 6. 嵌套滚动配置

```typescript
@Local nestedScroll: NestedScrollOptions = {
  scrollForward: NestedScrollMode.PARALLEL,
  scrollBackward: NestedScrollMode.PARALLEL
};

AtomicServiceEnhancedWeb({
  src: 'https://example.com',
  nestedScroll: this.nestedScroll
})
```

### 7. 消息通信

```typescript
// ArkTS 端
AtomicServiceEnhancedWeb({
  src: $rawfile('index.html'),
  onMessage: (event) => {
    console.info('Received message:', event.data);
  }
})

// H5 端
has.asWeb.postMessage({
  data: { name: 'Test', value: 123 },
  callback: (err, res) => {
    console.log('Post message result:', res);
  }
});
```

### 8. UserAgent 配置

```typescript
AtomicServiceEnhancedWeb({
  src: 'https://example.com',
  controller: this.controller,
  onControllerAttached: () => {
    this.controller.setCustomUserAgent('Mozilla/5.1 (Phone; OpenHarmony 5.0) AppleWebKit/537.36...');
  }
})
```

## NavDestination 中使用

在 NavDestination 中使用时，需要传入 navPathStack：

```typescript
@ComponentV2
export struct WebComponent {
  @Local controller: AtomicServiceEnhancedWebController = new AtomicServiceEnhancedWebController();
  navPathStack: NavPathStack = new NavPathStack();

  build() {
    NavDestination() {
      AtomicServiceEnhancedWeb({
        src: $rawfile('index.html'),
        controller: this.controller,
        navPathStack: this.navPathStack
      })
    }
    .onReady((context: NavDestinationContext) => {
      this.navPathStack = context.pathStack;
    })
  }
}
```

## H5 与 ArkTS 通信方式

### 1. ArkTS → H5（通过 URL 参数）

适用于一次性数据传递，如登录 token：

```typescript
// ArkTS
@Local src: ResourceStr = 'resource://rawfile/page.html';

// 获取 token 后
this.src = this.src + `?token=${encodeURIComponent(token)}`;
```

```javascript
// H5
const params = new URLSearchParams(window.location.search);
const token = params.get('token');
```

### 2. H5 → ArkTS（通过 onMessage）

适用于持续通信：

```typescript
// ArkTS
AtomicServiceEnhancedWeb({
  onMessage: (event) => {
    const data = event.data;
    // 处理消息
  }
})
```

```javascript
// H5
has.asWeb.postMessage({
  data: { action: 'getUserInfo' },
  callback: (err, res) => {
    console.log('Result:', res);
  }
});
```

### 3. 通过路由跳转

适用于页面跳转场景：

```javascript
// H5
has.navPathStack.pushPath({
  name: 'DetailPage',
  param: { id: '123' },
  callback: (err, res) => { ... }
});
```

## 编译过程问题与解决方案

### 问题 1: 找不到 @atomicservice/ascfapi 模块

**原因**：项目未安装元服务专用依赖包

**解决方案**：该依赖需要在 HarmonyOS 开发者中心完成配置并设置业务域名，在普通开发环境中不可用。demo 改为 API 说明页面，使用黄色提示卡片说明限制。

### 问题 2: 类型检查错误（any 类型）

**原因**：项目使用 strict 模式，不允许 any 类型

**解决方案**：在 demo 中使用明确的事件类型（如 `OnPageBeginEvent`）或移除类型注解

### 问题 3: URLSearchParams 找不到

**原因**：ArkTS 标准库中可能未包含 URL 全局对象

**解决方案**：在 API 说明中使用字符串拼接方式演示参数传递

## 降级处理策略

当元服务环境不可用时（如未安装依赖），采用以下降级策略：

1. **UI 降级**：保留功能按钮和说明区域，禁用实际功能
2. **提示降级**：使用黄色提示卡片说明当前环境限制
3. **文档降级**：提供完整的 API 说明和代码示例，方便开发者理解功能

## 注意事项

1. **业务域名配置**：加载在线网页前必须完成业务域名配置
2. **敏感信息安全**：请勿在 URL 参数中传递敏感信息，敏感信息应通过服务端对接获取
3. **JS SDK 安装**：H5 端需要安装 `@atomicservice/aseweb-sdk` 才能使用相关功能
4. **无需 ASCF 注入**：AtomicServiceEnhancedWeb 不需要注入 ASCF 框架即可运行
5. **调试支持**：debug 证书默认支持 Web 调试

## 参考资料

- [AtomicServiceEnhancedWeb 组件开发指南](https://developer.huawei.com/consumer/cn/doc/atomic-guides/develop-atomicserviceenhancedweb)
- [从 ArkWeb 组件升级为 AtomicServiceEnhancedWeb](https://developer.huawei.com/consumer/cn/doc/atomic-guides/web-upgraded-to-atomicserviceweb)
- [AtomicServiceEnhancedWeb 组件参考](https://developer.huawei.com/consumer/cn/doc/atomic-guides/components-atomicserviceenhancedweb)
