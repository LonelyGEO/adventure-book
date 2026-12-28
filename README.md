# 冒险之书 · 灰灯镇纪事

[**打开试玩版**](https://lonelygeo.github.io/adventure-book/) · [单文件离线版](https://lonelygeo.github.io/adventure-book/offline.html)

在灰灯镇接下委托，再去探查地窟。六项属性决定骰子能帮你走多远，心境也会让角色改做另一个选择。试玩版包含三座地下城、九层地图、十二项公会委托，以及战斗、装备、锻造和交易。

<a href="https://lonelygeo.github.io/adventure-book/"><img src="docs/play.png" alt="手机扫码进入冒险之书" width="164"></a>

## 手机游玩

点 **开始新的冒险**，在冒险公会接一份委托。普通委托完成后要回公会提交。完成同一地区的采集、讨伐和救援，就能接下试炼，挑战第三层的头目。

- 点顶栏的生命、心境或金币可展开完整角色状态。点 **角色** 可以加点、换装和使用物品。
- **记录** 里有最近一次掷骰和旅程记录。**规则** 里有心境、判定区间和战斗公式的说明。
- 竖屏时工具栏在底部，手机横屏时移到右侧。**更多** 里可以回到标题、重新开始或下载离线版。
- 浏览器支持时，可从菜单或分享面板添加到主屏幕。首次打开请保持联网，等游戏资源缓存完毕后再离线使用。

<p>
  <img src="docs/title.png" alt="灰灯镇标题画面" width="30%">
  <img src="docs/town.png" alt="镇口和常用功能" width="30%">
  <img src="docs/explore.png" alt="雾灯地窟的九处地点" width="30%">
</p>

## 保存与换设备

游戏每次行动后写入当前浏览器的自动记录。镇口还有五个手动存档位。清除浏览器数据、无痕浏览或更换设备可能导致原来的进度不可用。

1. 在旧设备回到镇口，点 **存档 → 导出本局**，保存 JSON 文件。
2. 把文件传到新设备。第一次进入时先在镇口开一局，点 **存档 → 导入存档**。
3. 核对角色、等级与金币后，点 **导入并继续**。这会替换新设备上的自动记录，保留五个手动档。

游戏只在本机读写存档。不同网址、离线文件和浏览器之间没有云同步。

## 电脑与离线使用

- 下载源码后，可双击 `index.html`。Windows 也可以用 `启动游戏.bat`。
- 单文件版内含样式、图标和脚本。手机浏览器若只预览文件而不执行脚本，请使用上方的 HTTPS 网页。
- 在已经完成构建的电脑上，双击 `同网手机试玩.bat` 或运行 `npm run lan`，用连接同一个可信 Wi-Fi 的手机扫码。只分享一个游戏文件，关闭窗口后停止服务。访客网络隔离或防火墙可能阻止访问。

## 构建与验证

游戏运行无需安装依赖。重新构建或运行浏览器测试时使用 Node.js 20 以上版本。

```sh
npm ci
npm run build
npx playwright install chromium webkit
npm run test:campaign
npm run test:offline
```

在另一个终端从项目根目录启动本地预览。以下示例使用 Python 3，只监听本机。

```sh
python -m http.server 18431 --bind 127.0.0.1
```

```sh
npm test
npm run test:transfer
node tests/gameplay.cjs http://127.0.0.1:18431/dist/ webkit
node tests/campaign.cjs http://127.0.0.1:18431/dist/ chromium
```

常规回归覆盖小屏、横屏、交易、锻造、战斗、死亡与读档。完整主线测试固定骰子序列，从新局完成全部十二项委托，逐次核对人物和世界状态。离线测试会在浏览器缓存资源后关闭本地测试服务器，再验证恢复进度。

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `js/data.js`、`js/engine.js` | 试玩内容和规则引擎 |
| `index.html`、`styles.css`、`js/app.js` | 游戏页面与交互 |
| `mobile/` | 触摸布局、弹窗、城镇与地窟适配 |
| `js/transfer.js` | 镇口进度文件的导出与校验 |
| `assets/`、`game.webmanifest` | 标题插画与主屏图标 |
| `scripts/`、`tests/` | 构建、离线缓存和回归测试 |

`main` 保存源码，GitHub Pages 从 `gh-pages` 分支根目录读取构建后的 `dist/` 内容。发布时保留 `.nojekyll`。修改源码后需要重新构建并更新发布分支。

首次构建会在本机生成独立的网页调试口令。请保留 `网页开发者口令.local.txt` 和 `js/access.local.js`，不要把它们随网页或存档分享。调试入口只会修改当前浏览器的单机进度。
