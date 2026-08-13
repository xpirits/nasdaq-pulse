import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 8787;
const KEY = process.env.TWELVE_DATA_API_KEY;
const BASE = "https://api.twelvedata.com";

// 7 quote credits / refresh: friendly to an 8-credit/minute starter quota.
const SYMBOLS = ["QQQ","NVDA","AAPL","MSFT","AMZN","META","AVGO"];
const SECTORS = {
  QQQ: "指数代理",
  NVDA: "半导体",
  AAPL: "硬件",
  MSFT: "软件",
  AMZN: "互联网/消费",
  META: "互联网",
  AVGO: "半导体"
};

let quoteCache = { at: 0, data: null };
const chartCache = new Map();

function assertKey(res){
  if(!KEY){
    res.status(500).json({error:"TWELVE_DATA_API_KEY is missing. Put it in .env"});
    return false;
  }
  return true;
}

function normalizeBatch(raw){
  const result = [];
  for(const symbol of SYMBOLS){
    const q = raw?.[symbol] ?? (raw?.symbol === symbol ? raw : null);
    if(!q || q.status === "error") continue;
    const close = Number(q.close ?? q.price);
    const prev = Number(q.previous_close);
    result.push({
      symbol,
      name: q.name || symbol,
      sector: SECTORS[symbol],
      price: close,
      previousClose: prev,
      change: Number(q.change ?? (close-prev)),
      percentChange: Number(q.percent_change ?? ((close-prev)/prev*100)),
      open: Number(q.open),
      high: Number(q.high),
      low: Number(q.low),
      volume: Number(q.volume || 0),
      avgVolume: Number(q.average_volume || 0),
      marketOpen: Boolean(q.is_market_open),
      datetime: q.datetime || null,
      fiftyTwoWeek: q.fifty_two_week || null,
      extendedPrice: q.extended_price ? Number(q.extended_price) : null,
      extendedPercentChange: q.extended_percent_change ? Number(q.extended_percent_change) : null
    });
  }
  return result;
}

app.get("/api/market", async (req,res)=>{
  if(!assertKey(res)) return;
  try{
    const now = Date.now();
    if(quoteCache.data && now - quoteCache.at < 65000){
      return res.json({...quoteCache.data, cached:true});
    }
    const params = new URLSearchParams({
      symbol: SYMBOLS.join(","),
      apikey: KEY
    });
    const r = await fetch(`${BASE}/quote?${params}`);
    const raw = await r.json();
    if(!r.ok || raw?.status === "error"){
      return res.status(502).json({error:raw?.message || "Twelve Data quote request failed", raw});
    }
    const quotes = normalizeBatch(raw);
    if(!quotes.length) return res.status(502).json({error:"No quote data returned", raw});
    const payload = {quotes, fetchedAt:new Date().toISOString(), provider:"Twelve Data"};
    quoteCache = {at:now, data:payload};
    res.json(payload);
  }catch(e){
    res.status(500).json({error:e.message});
  }
});

app.get("/api/chart/:symbol", async (req,res)=>{
  if(!assertKey(res)) return;
  const symbol = String(req.params.symbol || "").toUpperCase();
  if(!SYMBOLS.includes(symbol)) return res.status(400).json({error:"Unsupported symbol"});
  const cached = chartCache.get(symbol);
  if(cached && Date.now()-cached.at < 15*60*1000) return res.json({...cached.data,cached:true});
  try{
    const params = new URLSearchParams({
      symbol,
      interval:"1day",
      outputsize:"60",
      order:"ASC",
      apikey:KEY
    });
    const r = await fetch(`${BASE}/time_series?${params}`);
    const raw = await r.json();
    if(!r.ok || raw?.status === "error"){
      return res.status(502).json({error:raw?.message || "Chart request failed", raw});
    }
    const values = (raw.values || []).map(v=>({
      datetime:v.datetime,
      open:Number(v.open), high:Number(v.high), low:Number(v.low),
      close:Number(v.close), volume:Number(v.volume || 0)
    }));
    const data = {symbol, values, meta:raw.meta || {}, provider:"Twelve Data"};
    chartCache.set(symbol,{at:Date.now(),data});
    res.json(data);
  }catch(e){
    res.status(500).json({error:e.message});
  }
});

app.get("/api/health",(req,res)=>res.json({
  ok:true,
  keyConfigured:Boolean(KEY),
  quoteSymbols:SYMBOLS,
  quoteCacheSeconds:65
}));
app.use(express.static(path.join(__dirname, "../dist")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../dist/index.html"));
});
app.listen(PORT,()=>console.log(`NASDAQ Pulse API running: http://localhost:${PORT}`));
