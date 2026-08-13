import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 8787;
const KEY = process.env.TWELVE_DATA_API_KEY;
const BASE = "https://api.twelvedata.com";

const GROUPS = [
  { id:"coreA", symbols:["QQQ","NVDA","AAPL","MSFT","AMZN","META","AVGO"] },
  { id:"coreB", symbols:["GOOGL","TSLA","AMD","NFLX","ORCL","PLTR","CRWD"] },
  { id:"coreC", symbols:["MU","QCOM","ARM","ASML","AMAT","LRCX","ADBE"] },
  { id:"sectorA", symbols:["XLK","SOXX","IGV","SKYY","CIBR","XLC","XLY"] },
  { id:"sectorB", symbols:["XLI","XLF","XLV","GLD","BNO","TLT","UUP"] },
  { id:"asia", symbols:["ASHR","MCHI","FXI","EWJ","EWY","EWH","EWT"] }
];

const META = {
  QQQ:["Nasdaq-100 代理","指数"],
  NVDA:["NVIDIA","半导体"], AAPL:["Apple","硬件"], MSFT:["Microsoft","软件"],
  AMZN:["Amazon","互联网/消费"], META:["Meta","互联网"], AVGO:["Broadcom","半导体"],
  GOOGL:["Alphabet","互联网"], TSLA:["Tesla","可选消费"], AMD:["AMD","半导体"],
  NFLX:["Netflix","媒体"], ORCL:["Oracle","软件"], PLTR:["Palantir","AI软件"], CRWD:["CrowdStrike","网络安全"],
  MU:["Micron","存储"], QCOM:["Qualcomm","芯片"], ARM:["Arm","芯片架构"], ASML:["ASML","半导体设备"],
  AMAT:["Applied Materials","半导体设备"], LRCX:["Lam Research","半导体设备"], ADBE:["Adobe","软件"],
  XLK:["科技","板块ETF"], SOXX:["半导体","板块ETF"], IGV:["软件","板块ETF"], SKYY:["云计算","板块ETF"],
  CIBR:["网络安全","板块ETF"], XLC:["通信服务","板块ETF"], XLY:["可选消费","板块ETF"],
  XLI:["工业","板块ETF"], XLF:["金融","板块ETF"], XLV:["医疗","板块ETF"],
  GLD:["黄金","宏观代理"], BNO:["布伦特原油","宏观代理"], TLT:["美国长债","宏观代理"], UUP:["美元指数","宏观代理"],
  ASHR:["A股 / 沪深市场","中国市场代理"], MCHI:["中国大盘","中国市场代理"], FXI:["中国50","中国市场代理"],
  EWJ:["日本市场 / 日经方向","日本市场代理"], EWY:["韩国市场 / KOSPI方向","韩国市场代理"],
  EWH:["香港市场","中国市场代理"], EWT:["台湾市场","亚洲市场代理"]
};

const quoteCache = new Map();
let groupIndex = 0;
let lastRefresh = null;
let lastError = null;
const chartCache = new Map();

function normalize(raw, symbol){
  const q = raw?.[symbol] ?? (raw?.symbol === symbol ? raw : null);
  if(!q || q.status === "error") return null;
  const price = Number(q.close ?? q.price);
  const prev = Number(q.previous_close);
  const pc = Number(q.percent_change ?? ((price-prev)/prev*100));
  if(!Number.isFinite(price)) return null;
  return {
    symbol,
    name:META[symbol]?.[0] || q.name || symbol,
    category:META[symbol]?.[1] || "",
    price,
    previousClose:prev,
    change:Number(q.change ?? price-prev),
    percentChange:pc,
    open:Number(q.open), high:Number(q.high), low:Number(q.low),
    volume:Number(q.volume || 0),
    marketOpen:Boolean(q.is_market_open),
    datetime:q.datetime || null,
    updatedAt:new Date().toISOString()
  };
}

async function fetchGroup(group){
  if(!KEY) throw new Error("TWELVE_DATA_API_KEY is missing");
  const params = new URLSearchParams({symbol:group.symbols.join(","),apikey:KEY});
  const r = await fetch(`${BASE}/quote?${params}`);
  const raw = await r.json();
  if(!r.ok || raw?.status === "error") throw new Error(raw?.message || "Twelve Data quote failed");
  for(const s of group.symbols){
    const item = normalize(raw,s);
    if(item) quoteCache.set(s,item);
  }
  lastRefresh = new Date().toISOString();
  lastError = null;
}

async function rotate(){
  const group = GROUPS[groupIndex % GROUPS.length];
  groupIndex++;
  try { await fetchGroup(group); }
  catch(e){ lastError = e.message; console.error("quote refresh:", e.message); }
}

if(KEY){
  rotate();
  setInterval(rotate, 70000);
}

const getQuotes = symbols => symbols.map(s=>quoteCache.get(s)).filter(Boolean);

app.get("/api/dashboard",(req,res)=>{
  const core = getQuotes(GROUPS.slice(0,3).flatMap(g=>g.symbols));
  const sectors = getQuotes(["XLK","SOXX","IGV","SKYY","CIBR","XLC","XLY","XLI","XLF","XLV"]);
  const macro = getQuotes(["QQQ","SOXX","GLD","BNO","TLT","UUP"]);
  const asia = getQuotes(["ASHR","MCHI","FXI","EWJ","EWY","EWH","EWT"]);
  res.json({
    core,sectors,macro,asia,
    lastRefresh,lastError,
    warming: quoteCache.size < 20,
    groupsLoaded: GROUPS.filter(g=>g.symbols.some(s=>quoteCache.has(s))).map(g=>g.id),
    provider:"Twelve Data",
    lowCreditMode:true
  });
});

const RANGE_MAP = {
  intraday:{interval:"5min",outputsize:"78"},
  day:{interval:"1day",outputsize:"90"},
  five:{interval:"30min",outputsize:"65"},
  month:{interval:"1day",outputsize:"31"},
  year:{interval:"1day",outputsize:"252"}
};

app.get("/api/chart/:symbol", async (req,res)=>{
  if(!KEY) return res.status(500).json({error:"TWELVE_DATA_API_KEY is missing"});
  const symbol=String(req.params.symbol||"").toUpperCase();
  const range=String(req.query.range||"day");
  const cfg=RANGE_MAP[range]||RANGE_MAP.day;
  const cacheKey=`${symbol}:${range}`;
  const ttl=range==="intraday"?3*60*1000:15*60*1000;
  const cached=chartCache.get(cacheKey);
  if(cached && Date.now()-cached.at<ttl) return res.json({...cached.data,cached:true});
  try{
    const params=new URLSearchParams({
      symbol,interval:cfg.interval,outputsize:cfg.outputsize,order:"ASC",apikey:KEY
    });
    const r=await fetch(`${BASE}/time_series?${params}`);
    const raw=await r.json();
    if(!r.ok || raw?.status==="error") return res.status(502).json({error:raw?.message||"Chart request failed"});
    const values=(raw.values||[]).map(v=>({
      datetime:v.datetime,open:Number(v.open),high:Number(v.high),
      low:Number(v.low),close:Number(v.close),volume:Number(v.volume||0)
    })).filter(v=>Number.isFinite(v.close));
    const data={symbol,range,values,meta:raw.meta||{},provider:"Twelve Data"};
    chartCache.set(cacheKey,{at:Date.now(),data});
    res.json(data);
  }catch(e){res.status(500).json({error:e.message})}
});

app.get("/api/health",(req,res)=>res.json({
  ok:true,keyConfigured:Boolean(KEY),cacheSize:quoteCache.size,lastRefresh,lastError
}));

app.use(express.static(path.join(__dirname,"../dist")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"../dist/index.html")));

app.listen(PORT,()=>console.log(`NASDAQ Pulse v3 running on ${PORT}`));
