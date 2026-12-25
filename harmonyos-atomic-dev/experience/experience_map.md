# Map Kit 元服务开发经验

## 概述

Map Kit 是华为提供的地图服务，支持在 HarmonyOS 应用/元服务中集成地图功能。本文档记录在元服务中使用 Map Kit 的开发经验和限制说明。

## 集成要求

Map Kit 为第三方服务，元服务中使用需要完整集成：

1. **开通服务**：在 HarmonyOS 开发者中心开通 Map Kit 服务
2. **配置认证**：配置 API Key 和签名证书指纹
3. **安装依赖**：`ohpm install @hms.core.map`
4. **配置组件**：在 module.json5 中添加 map 组件配置
5. **申请权限**：在 module.json5 中添加网络权限配置

在 `module.json5` 文件的 `requestPermissions` 字段中添加网络权限：

```json5
{
  "module": {
    "name": "entry",
    "type": "entry",
    "description": "$string:module_desc",
    "mainElement": "EntryAbility",
    "deviceTypes": [
      "default",
      "tablet"
    ],
    "requestPermissions": [
      {
        "name": "ohos.permission.INTERNET"
      }
    ]
  }
}
```

权限说明：
- `name`：权限名称，固定值为 `ohos.permission.INTERNET`
- 该权限用于访问网络，加载地图瓦片数据
- 元服务中属于 normal 级别权限，自动授予，无需用户授权

## API 支持情况（元服务）

根据官方文档，Map Component 从 API 4.1.0(11) 开始支持元服务，但实际编译环境存在兼容性问题。

### 支持的 API（文档描述）

- **MapComponent**：基础地图组件
- **mapType**：地图类型，支持 STANDARD/SATELLITE/TERRAIN
- **animateCamera**：相机动画控制
- **手势交互**：缩放、旋转、拖拽、倾斜手势
- **地图控件**：缩放控件、指南针、比例尺

### 限制说明

编译验证中发现以下限制：

1. **覆盖物功能**：Marker/Polyline/Circle/Polygon 等覆盖物 API 在当前编译环境中支持有限
2. **事件监听器**：支持的事件类型有限，部分事件名称不可用（如 cameraChange、cameraMoveEnd、compassClick 等）
3. **MapComponent 语法**：在 @ComponentV2 中的使用存在类型检查问题
4. **模拟器支持**：模拟器上部分功能可能不可用

### API 兼容性问题清单

| API | 文档描述 | 实际编译结果 |
|-----|---------|-------------|
| MapComponent | 从 4.1.0(11) 支持元服务 | 语法检查错误 |
| addMarker() | 支持元服务 | removeMarker() 方法不存在 |
| addPolyline() | 支持元服务 | removePolyline() 方法不存在 |
| addCircle() | 支持元服务 | removeCircle() 方法不存在 |
| addPolygon() | 支持元服务 | removePolygon() 方法不存在 |
| cameraChange 事件 | 支持元服务 | 事件类型不可用 |
| MapType.DARK | 支持 | 枚举值不存在 |

## 核心调用方式

### 基础地图初始化

```typescript
import { MapComponent, map, mapCommon } from '@kit.MapKit';

const mapOptions: mapCommon.MapOptions = {
  position: {
    target: {
      latitude: 39.9042,
      longitude: 116.4074
    },
    zoom: 10
  },
  mapType: mapCommon.MapType.STANDARD,
  rotateGesturesEnabled: true,
  scrollGesturesEnabled: true,
  zoomGesturesEnabled: true
};

MapComponent({
  mapOptions: mapOptions,
  mapCallback: (err, mapController) => {
    if (!err && mapController) {
      // 地图初始化成功
    }
  }
})
```

### 相机动画

```typescript
const target: mapCommon.LatLng = {
  latitude: 39.9042,
  longitude: 116.4074
};

const cameraPosition: mapCommon.CameraPosition = {
  target: target,
  zoom: 12
};

const cameraUpdate: map.CameraUpdate = map.newCameraPosition(cameraPosition);
mapController.animateCamera(cameraUpdate, 500);
```

### 地图类型切换

```typescript
mapController.setMapType(mapCommon.MapType.SATELLITE);
```

## 编译问题总结

### 问题 1：MapComponent 语法错误

```
ArkTS:ERROR: 'MapComponent' does not meet UI component syntax
```

**原因**：在 @ComponentV2 装饰器中使用 MapComponent 存在类型检查问题。

**解决**：需要使用条件渲染或单独的组件文件来避免直接在 @ComponentV2 中声明。

### 问题 2：事件类型不可用

```
ArkTS:ERROR: Argument of type '"cameraChange"' is not assignable
```

**原因**：元服务版本中支持的事件类型与文档描述不一致。

**解决**：避免使用不可用的事件类型，仅使用基础的 mapLoad 事件。

### 问题 3：覆盖物删除方法不存在

```
ArkTS:ERROR: Property 'removeMarker' does not exist
```

**原因**：移除单个覆盖物的方法在当前版本中不可用。

**解决**：需要使用清除所有覆盖物的方法或重新初始化地图。

## 降级处理策略

由于 Map Kit 在元服务中的支持有限，可采用以下降级策略：

### 1. 位置选择

使用 ScenarioFusionKit 的 chooseLocation 功能替代地图选择：

```typescript
import { scenarioFusionKit } from '@kit.ScenarioFusionKit';

scenarioFusionKit.chooseLocation({
  coordinate: { latitude: 39.9, longitude: 116.4 }
});
```

### 2. 地址选择

使用 ScenarioFusionKit 的 chooseAddress 功能：

```typescript
scenarioFusionKit.chooseAddress({
  coordinate: { latitude: 39.9, longitude: 116.4 }
});
```

### 3. 导航功能

通过 ScenarioFusionKit launchApp 拉起地图应用：

```typescript
scenarioFusionKit.launchApp({
  bundleName: 'com.huawei.maps.app',
  abilityName: 'MainAbility'
});
```

### 4. 位置展示

使用静态图片或简化版地图组件展示位置信息。

## 结论

Map Kit 在元服务中的支持情况与文档描述存在差异。建议：

1. **使用前验证**：在实际设备上验证 API 可用性
2. **降级准备**：准备好 ScenarioFusionKit 等替代方案
3. **服务集成**：确保完整的 Map Kit 服务配置
4. **模拟器测试**：模拟器支持可能有限，优先在真机上测试

## 参考资源

- Map Kit 官方文档：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/map-introduction
- Map Kit API 参考：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/map-api
- ScenarioFusionKit 文档：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides-scenario-fusion-kit