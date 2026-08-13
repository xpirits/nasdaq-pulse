# NASDAQ Pulse v2 — Real Data

这是上一版的真实行情升级版。

## 1. 配置 API Key

把 `.env.example` 复制一份，重命名为：

```text
.env
```

然后写：

```env
TWELVE_DATA_API_KEY=你的新TwelveDataKey
PORT=8787
```

不要把 `.env` 上传到 GitHub。

## 2. 安装与运行

Windows PowerShell：

```powershell
npm.cmd install
npm.cmd run dev
```

浏览器打开：

```text
http://localhost:5173
```

## 数据说明

- 页面使用 Twelve Data 的真实 quote 数据。
- 主卡使用 QQQ 作为 Nasdaq-100 的可交易实时代理，不冒充 NDX 官方指数点位。
- 默认读取 QQQ、NVDA、AAPL、MSFT、AMZN、META、AVGO。
- quote 服务端缓存 65 秒，前端约 70 秒刷新。
- 这样一次 quote 刷新消耗 7 个 symbol credits，比较适合低额度套餐。
- 日线使用 `/time_series`，每个股票服务端缓存 15 分钟。
- 若你的套餐额度更高，可在 `server/index.js` 增加股票和缩短缓存时间。

## 为什么没有直接实时市值？

Twelve Data 的 company profile/market cap 属于更高等级的 fundamentals 能力。这个版本改成了“成交量体量云”，对盘中观察资金活跃度更实用，而且完全基于当前真实 quote 数据。

## 公网部署

项目包含 Express 服务端，因此推荐 Vercel / Render / Railway 等支持服务端环境变量的平台。部署时把 `TWELVE_DATA_API_KEY` 放进平台环境变量，不要写进前端。
