# 工程权限声明与一致性核验

## 配置位置

| 场景 | 维护文件 |
| --- | --- |
| 原生 ASCF | 实际入口模块的 entry/src/main/module.json5，模块名以工程为准 |
| Taro | 已确认 ASCF 壳工程下的 entry/src/main/module.json5，通常为 ascf-project/entry/src/main/module.json5 |
| uni-app | 工程根 harmony-mp-configs/entry/src/main/module.json5，由工具链合入中间工程 |

不能把 Taro 或 uni-app 的最终修改写到生成的 ascf_src、rawfile、dist 或 unpackage。配置文件存在时只增量合并，不覆盖模块身份、abilities、既有 metadata、依赖或其他权限。uni-app 配置文件缺失时先核对当前任务是否确需权限声明或 Debug 预置及工具链模板，不在无此需求时强行创建。

## 云端与工程对照

取得[云侧配置](cloud-setup.md)的实际权限集合后，列出逐项对照：

| HarmonyOS开发者中心 权限名称 | 工程权限标识 | 真实用途 | 工程已有/待新增 | 差异与处理 |
| --- | --- | --- | --- | --- |
| 按实际协议填写 | 从[权限参考表](permissions.md)及官方说明核对 | 描述具体功能和使用时机 | 核对 requestPermissions | 明确云侧漏项、工程漏项、多配或名称不一致 |

表格按真实工程填写，不能把说明性占位项写入配置。只有链接而没有权限清单时先补问，不根据 URL 猜测需要定位或相机。运行时会核验云侧设备权限调用配置与工程声明的一致性；相关权限不一致时不能按“已接入”处理。

## 增量声明示例

以下仅展示定位权限的嵌套位置，不表示每个工程都应申请定位。只有真实业务需要且云侧已按该用途配置时才使用；其他权限按对应标识与版本要求核对。

```json
{
  "module": {
    "requestPermissions": [
      {
        "name": "ohos.permission.LOCATION",
        "reason": "$string:reason_location",
        "usedScene": {
          "abilities": ["EntryAbility"],
          "when": "inuse"
        }
      }
    ]
  }
}
```

1. 将权限对象合入现有 module.requestPermissions，按 name 去重，不用示例覆盖整个文件或数组。
2. reason_location 必须在入口模块的字符串资源中实际存在，文案说明本业务的真实用途，不使用笼统理由。
3. usedScene.abilities 填真实执行该权限业务的 Ability，EntryAbility 仅为示例；when 及可用字段按具体权限和工程实际要求核对。
4. 不默认添加后台定位等额外权限。受限权限还需相应准入和产品支持，不因参考表列出就认定当前工程可直接申请。
5. 修改后重新比较云侧与工程集合、权限用途、理由资源和入口模块，记录仍未解决的差异。

## 通过条件

真实所需权限已逐项确认，云侧与工程对应且无遗漏或多配，使用理由与资源有效、配置落在权威目录。没有敏感权限的 uni-app 场景按云侧资料中的例外处理，不人为添加不需要的敏感权限。
