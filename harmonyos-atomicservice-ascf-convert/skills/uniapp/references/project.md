## 一、uni-app 项目概述

### 1.1 项目简介

uni-app 是基于 Vue.js 的跨平台开发框架，支持 Vue 2 和 Vue 3。通过一套代码可编译到多个平台，ASCF 元服务（鸿蒙元服务）是其中之一。

ASCF 元服务是运行在 HarmonyOS 上的轻量级应用形态，无需安装、即用即走。uni-app 项目通过 `mp-harmony` 编译目标，将 Vue 代码编译为 ASCF 元服务。

参考文档：[uni-app 鸿蒙元服务介绍](https://uniapp.dcloud.net.cn/tutorial/mp-harmony/intro.html)

### 1.2 「转成 ASCF 元服务」的含义

用户说「转成 ASCF 元服务 / 转成元服务 / 转成 ascf 项目」时，对 uni-app 项目而言**就是走 `mp-harmony` 编译链路**，**没有独立的 convert 工具或转换步骤**：

- 用户意图 = 让当前 uni-app 工程以 `mp-harmony` 为目标编译产出鸿蒙元服务（`.hap`）
- 直接调用 `build_package` 工具（`mp-harmony, debug` 调试运行 / `mp-harmony, release` 发布打包）即完成「转换」
- **禁止**寻找、调用或尝试任何名为 convert 的工具/技能（如 `ascf convert`、`ascf-toolkit`、`harmonyos-atomicservice-convert-native`），也**禁止**用 bash 跑 `ascf build`/`assembleHap`/`hvigor`
- 「转换」前后的适配工作（`has`→`uni` 替换、条件编译、权限配置等）由本技能业务知识指导，详见下文各章节

### 1.3 项目结构

#### HBuilderX 可视化界面创建的项目

```
├── pages/
├── static/
├── unpackage/
├── App.vue
├── main.js
├── manifest.json
└── pages.json
```

#### vue-cli 命令行创建的项目

```
├── dist/
├── node_modules/
├── src/
│   ├── pages/
│   ├── static/
│   ├── App.vue
│   ├── main.js
│   ├── manifest.json
│   └── pages.json
├── package.json
└── vite.config.js
```

#### 主要区别

命令行方式创建的项目多了一层 `src/` 文件夹，`manifest.json` 在 `src/` 目录下。

### 1.4 manifest.json 中 ASCF 元服务配置

ASCF 元服务的配置在 `manifest.json` 的 `mp-harmony` 节点下，主要包括应用包名（`bundleName`）和签名配置（`signingConfigs`）：

```json
{
  "mp-harmony": {
    "distribute": {
      "bundleName": "com.atomicservice.{appid}",
      "signingConfigs": {
        "default": { ... },
        "release": { ... }
      }
    }
  }
}
```

- **`bundleName`**：应用包名，格式为 `com.atomicservice.{appid}`（详见第五节）
- **`signingConfigs`**：签名配置，`default` 为调试签名、`release` 为发布签名（详见第四节）

参考文档：[manifest.json 配置 - mp-harmony](https://uniapp.dcloud.net.cn/collocation/manifest.html#mp-harmony)

### 1.5 条件编译

如果代码只需在 ASCF 元服务平台运行，使用条件编译进行平台区分。ASCF 元服务的平台标识为 `MP-HARMONY`：

```javascript
// #ifdef MP-HARMONY
// 仅在 ASCF 元服务平台执行的代码
// #endif

// #ifndef MP-HARMONY
// 除 ASCF 元服务外其他平台执行的代码
// #endif
```

参考文档：[条件编译 - 平台差异处理](https://uniapp.dcloud.net.cn/tutorial/platform.html#%E6%9D%A1%E4%BB%B6%E7%BC%96%E8%AF%91%E5%A4%84%E7%90%86%E5%A4%9A%E7%AB%AF%E5%B7%AE%E5%BC%82)

### 1.6 权限配置

ASCF 元服务的权限配置在项目根目录下 `harmony-mp-configs/entry/src/main/module.json5` 中声明。以下是配置网络权限的示例：

```json5
{
    "module": {
        "requestPermissions": [
            // 网络权限配置示例
            {
                "name": "ohos.permission.INTERNET",
                "reason": "$string:app_name",
                "usedScene": {
                    "abilities": ["EntryAbility"],
                    "when": "always"
                }
            }
        ]
    }
}
```

参考文档：[HarmonyOS 模块配置文件](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/module-configuration-file)

### 1.7 其它说明

ASCF 元服务平台中，`has` 对象需替换为 `uni` 对象调用接口。例如：

| has API | uni API |
|---------|---------|
| `has.showModal()` | `uni.showModal()` |
| `has.request()` | `uni.request()` |
| `has.login()` | `uni.login()` |

### 1.8 harmony-mp-configs 与 module.json5

**`harmony-mp-configs/` 文件夹的作用**：这是 uni-app 项目转鸿蒙元服务（mp-harmony）时，存放鸿蒙侧原生配置的目录（位于工程根下，与 `src/`、`pages.json` 平级）。其中的 `entry/src/main/module.json5` 是鸿蒙元服务的**模块配置文件**，用于声明模块的权限（`module.requestPermissions`）、能力（`abilities`）及模块元数据 `metadata` 等；HBuilderX 构建时会将该目录下的配置合并进鸿蒙中间工程。

**module.json5 的创建与模板**：

- **模板**：以本小节下方内嵌的 `module.json5` 模板为准（模板内容见下），创建/修改 `harmony-mp-configs/entry/src/main/module.json5`
- **创建规则（判断标准）**：
  - **文件不存在** → 按下方模板创建完整文件（含 `abilities`、`srcEntry`、`dependencies` 等字段）
  - **文件已存在且含 `metadata.client_id` 字段** → 视为宿主已维护，**仅做增量修改**（只增删目标字段如 `requestPermissions`、`metadata`，不整体重写、不删宿主写入的 `metadata.client_id`、`name`、`type`、`description` 等字段）
  - **文件已存在但内容不完整（缺少 `dependencies`/`abilities`/`srcEntry` 等字段，且无 `metadata.client_id`）** → 仍需**增量补全**：按模板补上缺失字段，但不得整体重写、不得删除文件已有的其他配置
- **模板内容**：

```json5
{
  "module": {
    "name": "entry",
    "type": "entry",
    "description": "$string:module_desc",
    "mainElement": "EntryAbility",
    "deviceTypes": [
      "phone",
      "tablet"
    ],
    "deliveryWithInstall": true,
    "installationFree": true,
    "pages": "$profile:main_pages",
    "abilities": [
      {
        "name": "EntryAbility",
        "srcEntry": "./ets/entryability/EntryAbility.ets",
        "description": "$string:EntryAbility_desc",
        "icon": "$media:app_icon",
        "label": "$string:EntryAbility_label",
        "startWindowIcon": "$media:startIcon",
        "startWindowBackground": "$color:start_window_background",
        "exported": true,
        "skills": [
          {
            "entities": ["entity.system.home"],
            "actions": ["action.system.home"]
          }
        ]
      }
    ],
    "srcEntry": "./ets/abilitystage/AbilityStage.ets",
    "requestPermissions": [
      {
        "name": "ohos.permission.INTERNET",
        "usedScene": {
          "abilities": ["EntryAbility"],
          "when": "always"
        }
      },
      {
        "name": "ohos.permission.GET_NETWORK_INFO",
        "usedScene": {
          "abilities": ["EntryAbility"],
          "when": "always"
        }
      },
      {
        "name": "ohos.permission.VIBRATE"
      }
    ]
  }
}
```

- **常用增量修改**：
  - **声明权限**：在 `module.requestPermissions` 数组内追加权限对象（如 `ohos.permission.LOCATION`、`ohos.permission.CAMERA`），`name` 为权限标识，必要时带 `reason`（引用字符串资源）与 `usedScene`

---

