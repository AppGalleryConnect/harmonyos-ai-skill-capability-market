# Connectivity Kit 元服务开发经验

## 可用/不可用 API 清单

### 元服务支持的 API

| 模块 | 导入路径 | 可用功能 | 权限要求 |
|------|---------|---------|---------|
| 蓝牙设置 | `@kit.ConnectivityKit.access` | `getState()`, `enableBluetooth()`, `disableBluetooth()`, `on/off('stateChange')`, `getRemoteDeviceName()`, `getPairState()`, `getPairedDevices()`, `setRemoteDeviceName()`, `pairDevice()` | `ohos.permission.ACCESS_BLUETOOTH` (normal) |
| 设备发现 | `@kit.ConnectivityKit.connection` | `startBluetoothDiscovery()`, `stopBluetoothDiscovery()`, `on/off('bluetoothDeviceFind')`, `getRemoteDeviceName()`, `pairDevice()`, `getPairedDevices()` | `ohos.permission.ACCESS_BLUETOOTH` (normal) |
| BLE 广播 | `@kit.ConnectivityKit.ble` | `startAdvertising()`, `stopAdvertising()` | `ohos.permission.ACCESS_BLUETOOTH` (normal) |
| BLE 扫描 | `@kit.ConnectivityKit.ble` | `startBLEScan()`, `stopBLEScan()`, `on/off('BLEDeviceFind')` | `ohos.permission.ACCESS_BLUETOOTH` (normal) |
| GATT Client | `@kit.ConnectivityKit.ble` | `createGattClientDevice()`, `connect()`, `disconnect()`, `getServices()`, `readCharacteristicValue()`, `writeCharacteristicValue()`, `getRssiValue()`, `setBLEMtuSize()`, `setCharacteristicChangeNotification()`, `setCharacteristicChangeIndication()`, `on/off('BLECharacteristicChange')`, `on/off('BLEConnectionStateChange')`, `on/off('BLEMtuChange')`, `readDescriptorValue()`, `writeDescriptorValue()`, `getDeviceName()` | `ohos.permission.ACCESS_BLUETOOTH` (normal) |
| GATT Server | `@kit.ConnectivityKit.ble` | `createGattServer()`, `addService()`, `removeService()`, `close()`, `on/off('characteristicRead')`, `on/off('characteristicWrite')`, `on/off('connectionStateChange')`, `notifyCharacteristicChanged()`, `sendResponse()`, `on/off('descriptorRead')`, `on/off('descriptorWrite')` | `ohos.permission.ACCESS_BLUETOOTH` (normal) |
| 常量定义 | `@kit.ConnectivityKit.constant` | `ProfileConnectionState`, `GattWriteType`, `ScanDuty`, `MatchMode` 等 | - |

**判断依据**: `raw/harmonyos-atomic-service/guide/` 目录下有对应的蓝牙开发指南（蓝牙设置开发指导、广播开发指导、通用属性协议开发指导），且使用的权限 `ACCESS_BLUETOOTH` 为 normal 级别，元服务可声明。

**重要修正**: 之前认为所有 Connectivity Kit API 在元服务中不可用是错误的。实际上蓝牙基础功能（access/ble/gatt/connection）在元服务中可用，只需申请 normal 级别的 ACCESS_BLUETOOTH 权限。

### 元服务不可用的 API

| 模块 | 导入路径 | 不可用原因 |
|------|---------|----------|
| A2DP | `@ohos.bluetooth.a2dp` | 蓝牙音频协议，元服务无对应指南 |
| HFP | `@ohos.bluetooth.hfp` | 免提协议，元服务无对应指南 |
| HID | `@ohos.bluetooth.hid` | 人机接口协议，元服务无对应指南 |
| MAP | `@ohos.bluetooth.map` | 消息访问协议，元服务无对应指南 |
| PAN | `@ohos.bluetooth.pan` | 蓝牙网络共享，系统级管理 |
| Socket | `@ohos.bluetooth.socket` | SPP/RFCOMM 串口通信，元服务无对应指南 |
| PBAP | `@ohos.bluetooth.pbap` | 电话簿访问协议，元服务无对应指南 |
| NFC 控制器 | `@ohos.nfc.controller` | 需要系统级权限 `MANAGE_SECURE_SETTINGS` |
| NFC 标签 | `@ohos.nfc.tag` | 需要系统级 NFC 权限 |
| NFC 卡模拟 | `@ohos.nfc.cardEmulation` | 需要系统级 NFC 卡模拟权限 |
| WiFi 管理器 | `@ohos.wifiManager` | 需要系统级权限 `SET_WIFI_INFO` / `MANAGE_WIFI_CONNECTION` |
| WiFi 扩展 | `@ohos.wifiManagerExt` | 需要系统级权限 |

## 核心调用方式和参数说明

### 1. 蓝牙设置

```typescript
import { access } from '@kit.ConnectivityKit'

// 获取蓝牙状态
let state: access.BluetoothState = access.getState()
// 状态值: STATE_OFF(0), STATE_TURNING_ON(1), STATE_ON(2), STATE_TURNING_OFF(3), STATE_BLE_TURNING_ON(4), STATE_BLE_ON(5)

// 开启/关闭蓝牙
access.enableBluetooth()
access.disableBluetooth()

// 监听状态变化
access.on('stateChange', (data: access.BluetoothState) => {
  console.info(`状态变更: ${data}`)
})
access.off('stateChange', callback)
```

### 2. 设备发现与配对

```typescript
import { connection } from '@kit.ConnectivityKit'

// 订阅设备发现事件
connection.on('bluetoothDeviceFind', (data: Array<string>) => {
  let mac = data[0]
  let name = connection.getRemoteDeviceName(mac)
})

// 开始/停止扫描
connection.startBluetoothDiscovery()
connection.stopBluetoothDiscovery()

// 获取已配对设备
let paired: Array<string> = connection.getPairedDevices()

// 配对设备
connection.pairDevice(deviceId)
```

**注意**: `connection` 从 `@kit.ConnectivityKit` 导入，不是 `@ohos.net.connection`（网络连接模块）。同一文件中不能同时导入两者，因为名称冲突。

### 3. BLE 广播

```typescript
import { ble } from '@kit.ConnectivityKit'

// 广播设置参数
let setting: ble.AdvertiseSetting = {
  interval: 160,        // 广播间隔，最小 160ms，范围 160 - 16777215
  txPower: 0,           // 发射功率：-40, -20, -16, -12, -8, -4, 0, 1, 2, 3, 4
  connectable: true     // 是否可连接
}

// 广播数据
let advData: ble.AdvertiseData = {
  serviceUuids: ["00001888-0000-1000-8000-00805f9b34fb"],
  manufactureData: [{
    manufactureId: 4567,
    manufactureValue: buffer
  }],
  serviceData: [{
    serviceUuid: "00001888-0000-1000-8000-00805f9b34fb",
    serviceValue: buffer
  }]
}

// 开始/停止广播
ble.startAdvertising(setting, advData, advResponse)
ble.stopAdvertising()
```

### 4. BLE 扫描

```typescript
import { ble } from '@kit.ConnectivityKit'

// 扫描过滤器
let scanFilter: ble.ScanFilter = {
  manufactureId: 4567,
  manufactureData: buffer,
  manufactureDataMask: buffer
}

// 扫描选项
let scanOptions: ble.ScanOptions = {
  interval: 0,
  dutyMode: ble.ScanDuty.SCAN_MODE_LOW_POWER,  // SCAN_MODE_LOW_POWER / SCAN_MODE_BALANCED / SCAN_MODE_LOW_LATENCY
  matchMode: ble.MatchMode.MATCH_MODE_AGGRESSIVE  // MATCH_MODE_AGGRESSIVE / MATCH_MODE_STICKY
}

// 订阅扫描结果
ble.on('BLEDeviceFind', (data: Array<ble.ScanResult>) => {
  for (let result of data) {
    console.info(`设备: ${result.deviceId}, RSSI: ${result.rssi}`)
  }
})

// 开始/停止扫描
ble.startBLEScan([scanFilter], scanOptions)
ble.stopBLEScan()
ble.off('BLEDeviceFind')
```

### 5. GATT Client 连接

```typescript
import { ble, constant } from '@kit.ConnectivityKit'

// 创建客户端
let gattClient = ble.createGattClientDevice("11:22:33:AA:BB:FF")

// 订阅连接状态变化
gattClient.on('BLEConnectionStateChange', (stateInfo: ble.BLEConnectionChangeState) => {
  if (stateInfo.state === constant.ProfileConnectionState.STATE_CONNECTED) {
    // 连接成功
  }
})

// 发起连接
gattClient.connect()

// 发现服务
gattClient.getServices().then((result: Array<ble.GattService>) => {
  for (let service of result) {
    console.info(`服务: ${service.serviceUuid}`)
  }
})

// 读取特征值
let characteristic: ble.BLECharacteristic = {
  serviceUuid: "00001810-0000-1000-8000-00805F9B34FB",
  characteristicUuid: "00001820-0000-1000-8000-00805F9B34FB",
  characteristicValue: buffer,
  descriptors: []
}
gattClient.readCharacteristicValue(characteristic).then((outData: ble.BLECharacteristic) => {
  // 处理返回数据
})

// 写入特征值
gattClient.writeCharacteristicValue(characteristic, ble.GattWriteType.WRITE, (err) => {
  if (err) {
    console.error(`写入失败: ${err.code}`)
  }
})

// 关闭客户端
gattClient.disconnect()
gattClient.off('BLEConnectionStateChange')
gattClient.close()
```

### 6. GATT Server 服务

```typescript
import { ble } from '@kit.ConnectivityKit'

// 创建服务端
let gattServer = ble.createGattServer()

// 添加服务
let gattService: ble.GattService = {
  serviceUuid: "00001810-0000-1000-8000-00805F9B34FB",
  isPrimary: true,
  characteristics: [characteristic]
}
gattServer.addService(gattService)

// 订阅读请求
gattServer.on('characteristicRead', (charReq: ble.CharacteristicReadRequest) => {
  let serverResponse: ble.ServerResponse = {
    deviceId: charReq.deviceId,
    transId: charReq.transId,
    status: 0,
    offset: charReq.offset,
    value: responseData
  }
  gattServer.sendResponse(serverResponse)
})

// 订阅写请求
gattServer.on('characteristicWrite', (charReq: ble.CharacteristicWriteRequest) => {
  // 处理写请求
})

// 通知客户端
gattServer.notifyCharacteristicChanged(deviceId, serviceNotifyCharacteristic, notifyValue)

// 关闭服务端
gattServer.removeService(serviceUuid)
gattServer.off('connectionStateChange')
gattServer.close()
```

## 编译过程中的问题和解决方案

### 0. 编译注意事项

1. **模块导入**: 所有蓝牙 API 统一从 `@kit.ConnectivityKit` 导入（access、connection、ble、constant），不要从 `@ohos.bluetooth.*` 单独导入
2. **connection 命名冲突**: `@kit.ConnectivityKit` 的 `connection`（蓝牙连接管理）和 `@ohos.net.connection`（网络连接管理）名称相同，同一文件中不能同时导入
3. **类型安全**: `access.BluetoothState` 枚举可直接用于 switch-case，`constant.ProfileConnectionState` 用于 GATT 连接状态判断
4. **编译通过**: Connectivity Kit 的蓝牙 API 在 SDK 中默认可用，无需额外配置依赖

### 1. 项目已有编译错误

项目中存在一些已知的编译错误，主要与其他 Kit 的 demo 文件相关。这些错误不影响 Connectivity Kit 功能的正常开发和使用。

**解决方案**：专注于 Connectivity Kit 相关的功能开发，其他 Kit 的编译错误需要在各自的任务中解决。

### 2. 目录命名规范

根据任务要求，demo 文件存放目录为 `connectivity-kit.md`（包含 `.md` 后缀），这与常规的目录命名方式不同，但按照要求实现。

**注意**：在引用该目录中的文件时，import 路径需要使用 `../connectivity-kit.md/`。

### 3. 模块导出规范

所有 demo 文件必须使用 `export struct` 导出结构体，确保 Index.ets 中能够正确导入和使用。

**示例**：
```typescript
@ComponentV2
export struct ConnectivityKitBluetoothSetting {
  // ...
}
```

## 测试过程中的问题和解决方案

### 1. `[201] permission denied` — 蓝牙权限未运行时授权

**现象**：调用 `gattClient.connect()` 发起 GATT 连接时，抛出错误 `[201] permission denied`。

**原因**：`ohos.permission.ACCESS_BLUETOOTH` 虽然在文档中标注为 normal 级别，但在实际设备上属于 `user_grant` 类型。仅在 `module.json5` 中声明权限是不够的，必须在运行时通过 `requestPermissionsFromUser()` 向用户弹窗请求授权。

**解决方案**：在 `EntryAbility.onCreate()` 中添加运行时权限请求：

```typescript
private requestBluetoothPermission(): void {
  const permissions: Permissions[] = [
    'ohos.permission.ACCESS_BLUETOOTH'
  ];
  const atManager = abilityAccessCtrl.createAtManager();
  atManager.requestPermissionsFromUser(this.context, permissions)
    .then((result: PermissionRequestResult) => {
      if (result.authResults[0] === 0) {
        hilog.info(DOMAIN, 'testTag', 'Bluetooth permission granted');
      } else {
        hilog.warn(DOMAIN, 'testTag', 'Bluetooth permission denied');
      }
    })
    .catch((error: BusinessError) => {
      hilog.error(DOMAIN, 'testTag', 'Request bluetooth permission failed');
    });
}
```

**关键要点**：
- `module.json5` 声明是前提条件，但**不能替代**运行时请求
- 重新安装 App 后首次启动会弹出授权弹窗，用户允许后权限才会生效
- 如果用户拒绝，需要在 App 内引导用户去系统设置中手动开启

### 2. GATT 连接测试需要两台真机设备

**现象**：单台设备无法完整测试 BLE GATT 连接流程。

**原因**：GATT 协议是 Client/Server 架构，代码中的 `createGattClientDevice()` 是创建 GATT Client 连接到远端设备，需要有一个 GATT Server 端设备提供 BLE 服务。

**测试所需设备**：
| 角色 | 说明 |
|------|------|
| 设备 A | 运行本 App，作为 GATT Client |
| 设备 B | 作为 GATT Server（另一台手机、BLE 开发板如 ESP32/nRF52、智能手环等） |

**替代方案**：
- 在另一台 HarmonyOS 设备上使用 `ble.createGattServer()` + `ble.startAdvertising()` 实现 Server 端
- 使用 ESP32、nRF52 等 BLE 开发板作为 Server
- 模拟器不支持蓝牙，必须使用真机

### 3. GATT 操作的正确调用顺序

操作必须严格按以下顺序执行，否则会报错：

1. **请求权限** → `requestPermissionsFromUser(['ohos.permission.ACCESS_BLUETOOTH'])`
2. **创建客户端** → `ble.createGattClientDevice(deviceId)`
3. **订阅状态** → `gattClient.on('BLEConnectionStateChange', callback)`
4. **发起连接** → `gattClient.connect()`
5. **等待连接成功** → 在状态回调中确认 `STATE_CONNECTED`
6. **发现服务** → `gattClient.getServices()`
7. **读/写特征值** → `readCharacteristicValue()` / `writeCharacteristicValue()`
8. **断开释放** → `disconnect()` → `off()` → `close()`

> 跳过步骤 6 直接读写特征值会导致失败，因为 App 不知道远端设备提供了哪些服务和特征。

## 降级处理策略

对于元服务中不可用的 Connectivity API，推荐以下降级方案：

| 场景 | 不可用 API | 替代方案 |
|------|-----------|---------|
| 近距离数据传输 | BLE Socket (SPP) | 使用 BLE GATT 读写特征值实现数据通信 |
| 蓝牙音频控制 | A2DP / HFP | 引导用户使用系统蓝牙设置 |
| WiFi 网络管理 | wifiManager | 引导用户在系统设置中配置 WiFi |
| NFC 标签操作 | nfc.tag / nfc.controller | 建议开发为完整应用 |
| 设备间通信 | SPP Socket | 通过云端 HTTP/WebSocket 中转 |
| 物联网设备控制 | 多种受限 | 对于重度蓝牙依赖场景，建议开发完整应用 |

### 1. NFC 功能不可用

由于 NFC 相关 API 在元服务中不可用（需要系统级权限），建议以下降级方案：

- **引导用户使用 BLE**：通过 BLE 广播和扫描实现近距离数据传输
- **使用二维码**：通过 Scan Kit 生成和扫描二维码进行信息交换
- **应用形态**：如必须使用 NFC 功能，建议开发为完整应用而非元服务

### 2. WiFi 网络管理不可用

WiFi 管理需要系统级权限，元服务中无法直接控制 WiFi。降级方案：

- **引导用户配置**：提示用户在系统设置中完成 WiFi 配置
- **使用网络检测**：通过 `@ohos.net.connection` 检测网络连接状态
- **使用 Network Kit**：通过 HTTP/WebSocket 进行网络通信

### 3. 高级蓝牙协议不可用

A2DP、HFP、HID、MAP 等高级蓝牙协议在元服务中不可用：

- **使用 GATT 协议**：通过自定义服务实现设备间的数据传输
- **云端中转**：通过 Network Kit 与云端服务通信实现功能
- **应用形态**：如需要音频传输等高级功能，建议开发为完整应用

## 开发注意事项

1. **权限申请**：
     - 蓝牙基础功能需要在 `module.json5` 中声明 `ohos.permission.ACCESS_BLUETOOTH` 权限（normal级别）
     - 虽然 `ACCESS_BLUETOOTH` 是 normal 级别权限，但建议在运行时通过 `requestPermissionsFromUser` 请求用户授权
     - 权限申请的关键分两步：**① 在 `onCreate()` 中触发调用** 和 **② 实现请求方法**
    ```typescript
    // ===== 第①步：在 EntryAbility.onCreate() 中调用 =====
    onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
      // ...
      this.requestBluetoothPermission()  // 关键：必须在 onCreate 中触发
    }

    // ===== 第②步：实现请求方法 =====
    private requestBluetoothPermission(): void {
      const permissions: Permissions[] = ['ohos.permission.ACCESS_BLUETOOTH']
      const atManager = abilityAccessCtrl.createAtManager()
      atManager.requestPermissionsFromUser(this.context, permissions)
        .then((result: PermissionRequestResult) => {
          if (result.authResults[0] === 0) {
            // 权限已授予
          }
        })
    }
    ```

2. **蓝牙开关**：在调用蓝牙相关功能前，需先确认蓝牙已开启，可通过 `access.getState()` 检查。

3. **资源释放**：GATT Client 和 Server 使用完毕后，必须调用 `close()` 方法释放资源。

4. **事件订阅**：使用 `on()` 订阅事件后，在不再需要时应调用 `off()` 取消订阅，避免内存泄漏。

5. **真机测试**：蓝牙功能需要在真机上测试，模拟器无蓝牙硬件支持。

6. **连接状态管理**：GATT 连接是异步过程，需要订阅 `BLEConnectionStateChange` 事件监听状态变化。

7. **服务发现**：连接成功后，必须先调用 `getServices()` 进行服务发现，才能进行特征值读写操作。

8. **MTU 协商**：如需传输大量数据，可在连接成功后使用 `setBLEMtuSize()` 协商更大的 MTU 大小。

9. **权限配置注意**：
     - 避免在 `module.json5` 中重复声明同一权限
     - 虽然 `ACCESS_BLUETOOTH` 是 normal 级别权限，建议在代码中通过 `requestPermissionsFromUser` 主动请求授权
     - 新增权限时，在 `EntryAbility.onCreate()` 中添加调用即可：
    ```typescript
    // 新增权限时，在 onCreate() 中加一行调用
    this.requestXxxPermission()

    // 然后实现对应的请求方法
    private requestXxxPermission(): void {
      const permissions: Permissions[] = ['ohos.permission.XXX']
      const atManager = abilityAccessCtrl.createAtManager()
      atManager.requestPermissionsFromUser(this.context, permissions)
        .then((result: PermissionRequestResult) => {
          if (result.authResults[0] === 0) {
            // 权限已授予
          }
        })
    }
    ```