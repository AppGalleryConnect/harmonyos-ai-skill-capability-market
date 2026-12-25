# HarmonyOS Code Review Checklist

> 代码审查检查清单 - 用于审查 HarmonyOS/ArkTS 代码的常见问题和最佳实践

## 1. ArkTS 类型系统检查

1. 不支持 `{...obj}` 展开语法
2. 不支持 `obj[key]` 形式的动态访问
3. 错误：直接使用对象字面量类型 `const statusMap: Record<Status, { text: string; color: string }> = {...};` 需要先定义接口
4. 严格禁止将对象字面量作为类型声明使用，必须使用已定义的 interface 或 type
5. `Record` 字面量需要显式类型
6. 减少 `Array.from` 的使用
7. 核对图标资源存在，并验证目标 SDK 支持所用的系统符号
8. 生成函数时确保括号闭环
9. **禁止 any 类型**，所有变量、参数、返回值必须有明确类型声明，用具体 interface 替代 any
10. **限制类型断言 as**，用正确的类型定义替代 `as`，使用 `Record<string, Object>` 替代动态属性访问
11. **禁止 for..in 循环**，用 `Object.keys().forEach()` 或 `for..of` 替代

## 2. build() 规则检查

1. 禁止提前 `return`，`build(){if(!this.data){return;//编译错误}Column(){/*...*/}}`
2. 禁止在 build() 中声明变量
3. null 类型在嵌套回调中的收窄
4. 条件渲染使用 If/Else 组件或三元表达式，不能在 build() 中处理条件逻辑

## 3. V2 状态管理使用检查

1. V2 状态管理装饰器（@ObservedV2、@Trace、@ComponentV2、@Local、@Param）可直接使用，无需 import，错误示例：`import { ObservedV2, Trace } from '@kit.ArkUI'` 
2. 可选的 `@Param` 使用有效默认值，必传的 `@Param` 使用 `@Require` 并在调用处传值
3. 变量名称必须包含业务语义，**禁止使用 onClick、enable、borderRadius 等系统关键词作为变量名**，如 `borderRadius` → `cardBorderRadius`，`onClick` → `onCardClick`
4. import 语句必须置于文件顶部，ArkTS 不允许在其他语句之后出现 import
5. @ComponentV2 不支持通过 @Param 传递 builder 函数， 使用 `@BuilderParam` 装饰器替代

## 4. 组件属性检查

1. 尺寸约束使用 constraintSize， 如：`Column(){...}.constraintSize({maxHeight:'80%'})`
2. Scroller 使用时必须先声明实例，如：`private scroller:Scroller=new Scroller(); Scroll(this.scroller)`
3. 需要统一子项间距时使用构造参数 `space`，单个元素的外边距使用 `.margin()`
4. `GradientDirection` 属性支持 Left、Top、Right、Bottom、LeftTop、LeftBottom、RightTop、RightBottom、None
5. Column 的 alignItems 属性支持 HorizontalAlign，不支持 VerticalAlign；Row 的 alignItems 属性支持 VerticalAlign 不支持 HorizontalAlign
6. Stack 不支持 justifyContent 属性，改用 `.alignContent(Alignment.Center)`
7. Row 不支持 scrollable 属性
8. FontWeight 不支持 SemiBold，用 Bold 或 Medium 替代，仅支持 Lighter/Normal/Regular/Medium/Bold/Bolder
9. borderWidth 各方向直接接受 Length 数值，不需要嵌套对象， `.borderWidth({ bottom: 1 })` 而非 `.borderWidth({ bottom: { width: 1 } })`
10. layoutWeight 会在主轴分配时忽略元素自身尺寸设置，导致 Scroll 等组件的 .width('100%') 失效而被父容器默认居中——不要给 Scroll 设置 layoutWeight。

## 5. 资源与 API 检查

1. 核对图标和插图与设计一致，并保留具有交互含义的可访问名称
2. 工程存在分层跳转时，按既有路由约定或使用 `Navigation` 管理路由
3. showToast 已废弃，用 `this.getUIContext().getPromptAction().showToast()` 替代 `promptAction.showToast()`
4. 工程已有测试时，检查测试依赖与当前 SDK 兼容

## 6. 类型导入检查

1. 使用的类型必须显式导入，在文件头部添加缺失的类型导入，如 `import { TypeName } from '../../common/models/Models'`
2. interface/class 跨文件使用必须 export，ArkTS 中 interface 默认是模块私有的

## 7. 对象字面量检查

1. 所有对象字面量必须有对应 interface/class 声明，不能用 TypeScript 的类型推断
2. 禁止 `{ key: type }` 内联类型，须预定义 interface，如 `Array<{ icon: string }>` 改为预定义 interface
3. 数组元素类型不可推断 — `let items: SettingItem[] = []`

## 8. 页面跳转与渲染完整性检查

1. Navigation 容器必须正确配置 `navDestination` builder，所有 `NavDestination` 均需在 builder 中注册，否则路由跳转会失败导致白屏
2. 路由跳转路径必须与 `NavPathMap` 中注册的名称完全一致，禁止拼写错误或路径不存在
3. 页面组件的 `build()` 方法必须始终渲染至少一个根容器（Column/Row/Stack），禁止条件分支导致返回空内容引发白屏
4. 数据加载期间必须提供 loading 或骨架屏占位，禁止因异步数据未就绪导致页面空白
5. 禁止存在未关闭的弹窗（CustomDialog/AlertDialog/ActionSheet）/ 半模态（bindSheet）/ 遮罩层（overlay）残留，页面跳转后必须确保弹窗已关闭
6. 全屏遮罩（如 `.overlay()` 或绝对定位 Stack）不得阻断页面正常交互，必须设置 `hitTestBehavior(HitTestMode.Transparent)` 或正确的 `zIndex` 层级
7. 页面返回时必须正确清理状态，避免上一页面的弹窗/遮罩在返回后仍然显示
8. 使用 `NavDestination` 的 `onShown`/`onHidden` 生命周期管理资源加载与释放，防止页面不可见时仍在执行耗时操作
9. 使用 `Navigation` 时 `hideNavBar` 推荐为 false

## 9. 关键变量空指针防护检查

1. 路由参数通过 `?.` 可选链取值并用 `?? ''` 兜底，禁止直接解构可能为 `null` 的 `params`
2. 在路由分发入口验证必传参数并处理可选参数缺省
3. UI 组件属性（`fontSize`/`fontColor`/`width`）禁止传入可能为 `null` 的值，用 `??` 兜底
4. `ForEach` / `List` 数据源用 `?? []` 防空，`NavPathStack.pop()` 前判断 `size() > 0`

## See Also

- [arkts.md](arkts.md) — ArkTS 语言完整限制
- [元服务开发](atomic-development.md) — 工程实施与交付流程
