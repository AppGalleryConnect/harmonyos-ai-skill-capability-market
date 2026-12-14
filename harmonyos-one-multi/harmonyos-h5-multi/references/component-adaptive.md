# H5 组件自适应

命中 `H5-01` 时完整读取：组件在可用空间内溢出、截断、拉伸或出现横向滚动，以及 container query 不切换。页面骨架、导航位置或列数变化属于 `H5-02`（`responsive-layout.md`）。

## 基线

```html
<meta
	name="viewport"
	content="width=device-width, initial-scale=1, viewport-fit=cover"
/>
```

不要禁用用户缩放。全局使用 `box-sizing: border-box`，为图片、视频和长文本设置可收缩约束。

```css
*,
*::before,
*::after {
	box-sizing: border-box;
}
img,
video {
	max-inline-size: 100%;
	block-size: auto;
}
.text {
	min-inline-size: 0;
	overflow-wrap: anywhere;
}
```

这只能解决媒体溢出。出现图片模糊、资源过大、不同窗口需要不同构图、视频裁切或 `srcset/sizes` 问题时，转读 `responsive-media.md`，不要把资源选择塞进普通布局断点。

## 定位首个溢出容器

1. 找到 `scrollWidth > clientWidth` 的第一个容器，而不是先隐藏 body overflow。
2. 检查固定宽度、`min-width`、`white-space: nowrap`、绝对定位和负 margin。
3. 检查 Flex/Grid 子项是否缺少 `min-width: 0` 或 `minmax(0, 1fr)`。
4. 检查图片、video、canvas、table、代码块和 iframe 的固有宽度。

修根约束，而不是给 `body` 加 `overflow-x: hidden`：Flex 子项加 `min-inline-size: 0`，Grid 轨道用 `minmax(0, 1fr)`，长文本用 `overflow-wrap: anywhere`，表格和代码块放进自身可横向滚动的容器。

## 组件级响应


```css
.panel {
	container-type: inline-size;
}
.card {
	display: grid;
	gap: 16px;
}

@container (min-width: 512px) {
	.card {
		grid-template-columns: 160px minmax(0, 1fr);
	}
}
```

若最低内核不支持 container query，先保留单栏基线，再用 `@supports (container-type: inline-size)` 包裹增强规则。

动态 REM 或 px 转换插件工程中，`@container` 条件里的 `rem` 按动态根字号解析：根字号 37.5px 时 `32rem` = 1200px，组件几乎不会切换。阈值在生成 CSS 中必须是 `px`。工程有转换插件时，保留写法见 `responsive-layout.md` 的“动态 REM 页面的单位规则”（仅在工程有动态 REM 或转换插件时读取）；postcss-px2rem 解析 `@container` 会直接构建失败，含容器查询的样式要放进不经过它的文件。

## 第三方组件与项目定制样式

问题落在第三方组件（UI 组件库，或项目对它的定制覆盖）上时，按下面的顺序处理。所有改动都在 H5 工程内完成，不修改组件库源码。判断依据是样式来源和 DOM 事实，不依赖识别出是哪个库。

1. **先找生效的那一层。**在问题元素的 computed style 中查看出问题的属性来自哪里：库的默认样式（`node_modules` 或外部 CSS）、项目的定制层（主题变量、全局覆盖文件），还是内联样式。修改生效的那一层，不再叠一层新覆盖。
2. **优先用库自带的配置**，例如组件属性、主题 CSS 变量、全局配置组件。配置项名称从 `node_modules` 中库的类型定义或源码确认，不凭记忆写；确认不了时当作库不提供配置，改用第 3 步，并把“该库是否提供对应配置”列为待确认项。不修改 `node_modules`，不用 `!important` 硬压。
3. **默认只改当前区域。**沿用工程现有的样式隔离机制（如 Vue scoped 的 `:deep()`），以当前区域的类名作为选择器前缀，再穿透到组件内部；没有隔离机制的工程，直接以区域类名作为前缀。不写裸的全局选择器。挂在 `body` 下的弹层不在当前区域的 DOM 内，用库提供的弹层类名属性（如 `class-name`、`popupClassName`）挂一个本区域专用的类名作为前缀。改挂载点会影响定位和整页限宽，改之前先确认。
4. **项目定制层的原值不动，只在断点里补规则。**宽屏规则写在 `@media` 或 `@container` 中，窄屏下的定制效果保持不变。局部问题的规则写在当前页面或组件自己的样式里；只有第 5 步确认的全局问题，才写回项目原有的定制机制（主题变量就改变量，全局覆盖文件就写进该文件）。
5. **根因是全局的才改全局。**例如组件库与项目的设计基准不同（见 `rem-responsive.md`）、主题变量的基础值错误、安全区被重复消费。这类问题逐页局部修补只会把问题复制到各处。改全局前先搜出该组件的所有使用处，列出影响范围，交给开发者确认。

验证：挑选该组件有代表性的使用处，对比修改前后窄屏下的 computed style，确认一致；局部修改的区域之外，组件表现不变。

## 验证

- 最小支持宽度、组件所在容器的各个阈值及其 ±1px。
- 组件放进侧栏、分屏或多栏时，按容器宽度而不是 viewport 切换。
- 长标题、长数字、无空格字符串和文字放大（ArkWeb 中的构造方式见 `troubleshoot.md`）下无溢出、无重叠。
- 页面不再出现意外横向滚动；`scrollWidth` 不大于 `clientWidth`。
