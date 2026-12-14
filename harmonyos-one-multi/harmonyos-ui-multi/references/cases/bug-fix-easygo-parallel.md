# 平行视界问题修复案例

适用根因：`size-35` 配置未生效、`size-36` 页面配对错误、`size-37` 分栏尺寸错误、`size-38` UI 资源实例共用。`size-15` 的 Navigation 嵌套问题和 `size-23` 的 Auto 分栏空白仍按各自根因处理。

官方依据：[平行视界](https://developer.huawei.com/consumer/cn/doc/doccenter-multi-device/bpta-easygo-parallel)。开发者自配置从 API 23 开始；路由模式、页面对、过渡页、比例拖拽、页面级 drawableRect 和系统分屏支持等字段从 API 26 开始。

## EASYGO-01 宽屏或平行视界下内容区空白、页面配对错误

### 问题描述

宽屏或平行视界下页面只显示左侧内容，右侧为空；或者右侧显示了错误页面，进入详情后左右页面组合与预期不一致。

### 根因分析

- `size-15`：Navigation 包裹 SideBarContainer/Tabs 等分区容器，分区整体被当成 navBar，内容区无法独立显示。修复参见 [LAYOUT-06](bug-fix-size-layout.md#layout-06-navigation-包裹分区容器导致宽屏内容区空白)。
- `size-23`：普通 Navigation 的 Auto 自动进入 Split，详情路由栈为空。该问题在没有 EasyGo 时也会发生；没有分栏语义时显式使用 Stack，已有分栏语义时提供默认详情路由。
- `size-35`：EasyGo 文件没有在 entry 模块被引用，实际设备配置覆盖了 common，或只有长方形窗口配置而缺少方形窗口配置。
- `size-36`：EasyGo 主页、关联页或目标 Navigation 标识不对应实际页面；关联页需要动态参数；路由模式及页面配对规则不符；混用 Router 与 Navigation。
- `size-38`：左右页面共用同一个 UI 节点或资源实例，一侧显示后另一侧无法同时挂载。增加默认路由不能解决节点实例共用。

问题配置片段（Navigation 工程）：

```json
{
  "common": {
    "displayModeOptions": {
      "wideWindowMode": "navigationSplit",
      "navigationSplitOptions": {
        "homeNavigationId": "detailNavigation",
        "homePage": "pages/Index",
        "relatedPage": "pages/ProductDetail"
      }
    }
  }
}
```

上述片段未配置方形宽屏；假设全局路由组件的 id 为 `mainNavigation`，却绑定了局部 `detailNavigation`；还将 Router 的页面路径用作 Navigation 页面名称。商品详情如果依赖商品 ID，也不适合作为无参数关联页。

### 修复方案

entry 模块的 `module.json5` 中引用 profile 配置：

```json5
{
  "module": {
    // 保留已有 module 属性
    "easyGo": "$profile:easy_go"
  }
}
```

配置文件放在 `entry/src/main/resources/base/profile/easy_go.json`。Navigation 导航模式的 API 23 基线示例：

```json
{
  "common": {
    "displayModeOptions": {
      "wideWindowMode": "navigationSplit",
      "squareWindowMode": "navigationSplit",
      "navigationSplitOptions": {
        "homeNavigationId": "mainNavigation",
        "homePage": "navBar",
        "relatedPage": "CategoryPage",
        "enableReducedContainerSize": true
      }
    }
  }
}
```

- `mainNavigation` 对应实际全局 Navigation 的 `.id('mainNavigation')`。未配置时系统选最外层 Navigation；多个 Navigation 或最外层不是业务主路由时，显式绑定正确对象。
- `navBar` 表示 Navigation 首页；若业务主页是 NavDestination，改为其实际 `name`。关联页 `CategoryPage` 必须对应可创建且不依赖动态参数的页面。没有合适的关联页时不配置 `relatedPage`，不能把参数缺失导致的空白误判为布局问题。
- Router 工程使用 `routerSplit` 和 `routerSplitOptions`，页面标识取 pages 列表中的完整路径，如 `pages/Index`、`pages/CategoryPage`。不能在同一配置中同时放两种 options。
- `phone` 或 `tablet` 配置存在时，该设备不再采用 common 配置；设备专用配置需要提供完整的显示模式。自由多窗暂不支持平行视界。

API 26+ 需要购物模式时，在同一 `navigationSplitOptions` 内使用以下字段；这些字段不能直接复制给 API 23～25 的目标系统：

```json
{
  "homeNavigationId": "mainNavigation",
  "homePage": "navBar",
  "relatedPage": "CategoryPage",
  "enableReducedContainerSize": true,
  "mode": 0,
  "transPages": ["AddressEditPage"],
  "fullScreenPages": ["FullScreenImagePage"],
  "supportLandscapeFullscreen": true,
  "enableInSplitScreen": true,
  "wideSplit": { "ratio": "1 | 2" },
  "squareSplit": { "ratio": "1 | 1" }
}
```

`mode: 0` 是购物模式：右侧为栈顶，左侧为次栈顶，继续跳转时右页向左推入。`transPages` 中的临时编辑页固定在右侧，不执行右推左。`mode: 1` 是导航模式：左侧主页固定，后续内容在右侧显示；仅在导航模式用 `pagePairs` 配置 `{ "from": "CategoryPage", "to": "ProductDetail" }`，从对应源页跳到目的页时触发分栏，`to: "*"` 表示任意目的页。`mode` 必须是数值，不能写成 `"0"`/`"1"`。

`fullScreenPages` 暂时退出分栏，其页面隐藏后恢复分栏；不能与主页或关联页重复。`supportLandscapeFullscreen: true` 表示应用主动请求横屏时退出分栏，全屏页不出现左右栏属于配置预期。

## EASYGO-02 分栏后图片或文字截断

### 问题描述

平行视界左右分栏后，图片或文字超过当前页面的边界，被截断；改变左右比例后，截断范围进一步变化。

### 根因分析

页面只分配到一栏，但布局仍使用整窗宽度。`enableReducedContainerSize` 默认 false，此时 lpx、横向断点、窗口和屏幕宽度仍按原始尺寸计算。开启虚拟容器后再手工将宽度除以二，也会重复缩小。

问题计算示例：

```ts
// 整窗 drawableRect 不能直接当作单栏页面的宽度。
const rect = mainWindow.getWindowProperties().drawableRect
const contentWidthVp = uiContext.px2vp(rect.width)
// 将 contentWidthVp 固定写给右侧内容，可能跨出该页边界。
```

### 修复方案

优先使用有界父容器的百分比宽度、权重和组件自适应布局。兼容已有整窗计算时配置：

```json
{
  "common": {
    "displayModeOptions": {
      "wideWindowMode": "navigationSplit",
      "squareWindowMode": "navigationSplit",
      "navigationSplitOptions": {
        "homePage": "navBar",
        "enableReducedContainerSize": true
      }
    }
  }
}
```

虚拟容器按右侧页面尺寸缩放相关基准，退出分栏时自动失效；不能一直固定除以二。API 26+ 的不等比例或拖拽分栏尤其不能把两栏都当作相同的半窗宽度。配置系统分屏支持平行视界时，屏幕宽度仍使用原始尺寸，不应拿屏幕宽度代替页面尺寸。

依赖明确页面尺寸的自绘内容可使用 API 23+ 的 `navDestinationUpdate`/`routerPageUpdate` 回调中的页面大小，或 `onNavDestinationSizeChange()`/`onRouterPageSizeChange()` 随页面尺寸更新。用所属页面的宽高更新内容，而不是在 display 回调里查询整屏尺寸。

API 26+ 若内容依赖 `WindowProperties.drawableRect`，在 options 中增加 `drawableRectHook: true`，使其采用右侧页面的缩放范围。它不是所有左侧页面的尺寸接口；左右栏需要独立测量时仍应消费各自页面大小。

## EASYGO-03 右栏变宽后覆盖左栏

### 问题描述

左右分栏的显示窗口中，右栏变宽后，右栏内容越过分割线，覆盖左栏的文字、图片或按钮。

### 根因分析

- 手写分栏：两栏宽度相加超过父容器，或右栏使用固定 x 坐标、position/Stack 叠放；宽度变化后仍保留旧的左栏占位或右栏偏移。
- 平行视界：页面内容仍按整窗宽度布局，或比例拖拽后缓存的页面宽度和坐标没有更新（`size-37`）。
- `size-23` 的 Auto/Split 右栏无路由只解释空白，不解释覆盖；不能用切回 Stack 代替修复跨栏约束。

### 修复方案

手写分栏时让左栏占位与右栏剩余宽度在同一个有界父容器中分配：

```ts
Row() {
  Column() {
    Text('左栏内容')
  }
  .width('40%')
  .height('100%')

  Column() {
    Text('右栏内容')
      .width('100%')
  }
  .layoutWeight(1)
  .height('100%')
}
.width('100%')
.height('100%')
```

示例比例仅用于说明约束关系；业务已有分栏比例时保留其设计。移除右栏跨页面的固定定位，浮层限定在所属栏。平行视界按 EASYGO-02 使用所属页面尺寸，不能在系统分栏外再套一层整窗宽度的手写分栏。

API 26+ 的比例配置：`ratio` 为 `"正整数 | 正整数"`，范围 1:2～2:1。`isDraggable: true` 时 ratio 不再生效，初始为 1:1，可拖到 1:2、1:1、2:1 三档；不能依据 ratio 常量固定计算子内容尺寸。

## EASYGO-04 左右两页的同一图片只在一侧显示

### 问题描述

左右页面都需要显示同一图片或业务组件，但一侧正常，另一侧对应位置空白。

### 根因分析

左右页面通过 NodeContainer 等复用同一个 UI 资源实例。实例同一时刻只能显示在一个页面，不能因为图片地址相同就让两页共用一个节点树（`size-38`）。

### 修复方案

两页分别创建、挂载和释放 UI 资源实例，业务数据、图片地址可以共享；挂载节点必须独立。原来用一个共享 NodeController/节点实例给两个页面时，应改为每页持有自己的实例，而不是重复把同一个实例挂到另一侧。

### 验证要点

- 左右页面同时可见时，同一图片或组件在两侧都正常显示。
- 继续跳转、返回和开合后，两侧的实例没有相互抢占或残留空白。

## 配置与显示验证

- 核对 entry 的 easyGo 引用和最终 HAP 内的 profile 文件；在 API 23+ 目标系统重新安装构建结果，不套用旧版 Java/Android 的配置或安装规则。
- 分别检查长方形宽屏和方形宽屏、主页与关联页、连续跳转与返回、全屏页进出。系统分屏使用 API 26+ 并满足窗口尺寸条件，自由多窗按不支持处理。
- 拖动比例时检查截断和覆盖，并检查回到单栏后尺寸恢复。API 24+ 可用 `UIContext.isEasySplit()` 查询实际分栏状态；静态配置本身不能证明当前已进入分栏。
