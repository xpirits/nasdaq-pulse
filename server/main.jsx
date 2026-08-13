import React,{useEffect,useMemo,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import "./styles.css";

const nf=new Intl.NumberFormat("en-US",{maximumFractionDigits:2,minimumFractionDigits:2});
const cf=new Intl.NumberFormat("zh-CN",{notation:"compact",maximumFractionDigits:1});
const ranges=[["intraday","分时"],["day","日K"],["five","5日"],["month","月"],["year","年"]];
const c=v=>v>0?"up":v<0?"down":"flat";
const pct=v=>Number.isFinite(v)?`${v>=0?"+":""}${v.toFixed(2)}%`:"--";

function Num({value}){return <>{Number.isFinite(value)?nf.format(value):"--"}</>}
function MiniSpark({seed=0,positive=true}){
  const vals=Array.from({length:18},(_,i)=>50+Math.sin((i+seed)*.73)*5+i*(positive?.22:-.15)+Math.sin(i*1.8+seed)*2);
  const min=Math.min(...vals),max=Math.max(...vals),W=150,H=44;
  const d=vals.map((v,i)=>`${i?"L":"M"} ${i*W/(vals.length-1)} ${H-(v-min)/(max-min||1)*H}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} className={`miniSpark ${positive?"up":"down"}`}><path d={d}/></svg>
}

function InteractiveChart({data,range}){
  const ref=useRef(null); const [offset,setOffset]=useState(0); const [drag,setDrag]=useState(null); const [hover,setHover]=useState(null);
  useEffect(()=>{setOffset(0);setHover(null)},[data,range]);
  if(!data?.length) return <div className="emptyChart">正在读取真实行情…</div>;
  const visibleCount=range==="year"?90:range==="day"?60:range==="intraday"?65:Math.min(data.length,55);
  const maxOffset=Math.max(0,data.length-visibleCount), start=Math.max(0,data.length-visibleCount-Math.round(offset));
  const arr=data.slice(start,start+visibleCount),W=1100,H=390,P=22;
  const hi=Math.max(...arr.map(x=>x.high||x.close)),lo=Math.min(...arr.map(x=>x.low||x.close));
  const y=v=>P+(hi-v)/(hi-lo||1)*(H-P*2), step=(W-P*2)/Math.max(1,arr.length), isLine=range==="intraday";
  const line=arr.map((d,i)=>`${i?"L":"M"} ${P+i*step+step/2} ${y(d.close)}`).join(" ");
  const idx=hover==null?null:Math.max(0,Math.min(arr.length-1,Math.floor((hover-P)/step))), hv=idx==null?null:arr[idx];
  const down=e=>{ref.current?.setPointerCapture?.(e.pointerId);setDrag({x:e.clientX,base:offset})};
  const move=e=>{const r=ref.current?.getBoundingClientRect();if(!r)return;if(drag){const dx=e.clientX-drag.x;setOffset(Math.max(0,Math.min(maxOffset,drag.base+dx/10)))}setHover((e.clientX-r.left)/r.width*W)};
  const up=()=>setDrag(null);
  return <div className="chartWrap">
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className={`interactiveChart ${drag?"dragging":""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={()=>{up();setHover(null)}}>
      {[.2,.4,.6,.8].map(q=><line key={q} className="gridline" x1="0" x2={W} y1={H*q} y2={H*q}/>)}
      {isLine?<path d={line} className="priceLine"/>:arr.map((d,i)=>{const x=P+i*step+step/2,up=d.close>=d.open;return <g key={d.datetime+i} className={up?"cup":"cdown"}><line x1={x} x2={x} y1={y(d.high)} y2={y(d.low)}/><rect x={x-step*.25} width={Math.max(3,step*.5)} y={Math.min(y(d.open),y(d.close))} height={Math.max(2,Math.abs(y(d.open)-y(d.close)))} rx="2"/></g>})}
      {hv&&<><line className="cross" x1={P+idx*step+step/2} x2={P+idx*step+step/2} y1="0" y2={H}/><line className="cross" x1="0" x2={W} y1={y(hv.close)} y2={y(hv.close)}/><circle className="focusDot" cx={P+idx*step+step/2} cy={y(hv.close)} r="6"/></>}
    </svg>
    {hv&&<div className="tooltip"><b>{hv.datetime}</b><span>开 {nf.format(hv.open)}</span><span>高 {nf.format(hv.high)}</span><span>低 {nf.format(hv.low)}</span><span>收 {nf.format(hv.close)}</span></div>}
    <div className="dragHint">← 拖动查看历史 · 移动指针查看价位 →</div>
  </div>
}

function App(){
  const [d,setD]=useState({core:[],sectors:[],macro:[],asia:[]}),[selected,setSelected]=useState("NVDA"),[range,setRange]=useState("day"),[chart,setChart]=useState([]),[tab,setTab]=useState(0),[err,setErr]=useState("");
  const load=async()=>{try{const r=await fetch("/api/dashboard"),j=await r.json();setD(j);setErr(j.lastError||"")}catch(e){setErr(e.message)}};
  useEffect(()=>{load();const t=setInterval(load,30000);return()=>clearInterval(t)},[]);
  useEffect(()=>{let ok=true;setChart([]);fetch(`/api/chart/${selected}?range=${range}`).then(r=>r.json()).then(j=>{if(ok){if(j.error)setErr(j.error);else setChart(j.values||[])}}).catch(e=>setErr(e.message));return()=>{ok=false}},[selected,range]);
  useEffect(()=>{const t=setInterval(()=>setTab(x=>(x+1)%3),7000);return()=>clearInterval(t)},[]);
  const qqq=d.core?.find(x=>x.symbol==="QQQ"),stocks=(d.core||[]).filter(x=>x.symbol!=="QQQ");
  const topUp=[...stocks].sort((a,b)=>b.percentChange-a.percentChange).slice(0,5),topDn=[...stocks].sort((a,b)=>a.percentChange-b.percentChange).slice(0,5),sector10=(d.sectors||[]).slice(0,10),macro=d.macro||[];
  const asiaGroups=[{name:"中国证券市场",sub:"ETF代理 · 真实行情",symbols:["ASHR","MCHI","FXI","EWH"]},{name:"日本市场",sub:"重点市场代理",symbols:["EWJ"]},{name:"韩国 / 亚洲科技",sub:"重点市场代理",symbols:["EWY","EWT"]}],ag=asiaGroups[tab],asiaRows=(d.asia||[]).filter(x=>ag.symbols.includes(x.symbol));
  const maxVol=Math.max(1,...stocks.map(x=>x.volume||0));
  return <main className="app">
    <div className="pearlGlow g1"/><div className="pearlGlow g2"/>
    <nav className="nav glass"><div className="brand"><span className="logo">N</span><div><b>NASDAQ PULSE</b><small>GLOBAL TECH MARKET</small></div></div><div className="navStatus"><i className={qqq?.marketOpen?"live":""}/>{qqq?.marketOpen?"美股交易中":"最新市场快照"}</div></nav>
    {err&&<div className="notice">行情提示：{err}</div>}{d.warming&&<div className="warm">低额度保护模式正在轮询加载更多市场，首次打开约数分钟逐步补齐全部面板。</div>}
    <section className="hero glass press"><div><span className="eyebrow">NASDAQ-100 · QQQ REAL-TIME PROXY</span><h1><Num value={qqq?.price}/></h1><div className={`heroPct ${c(qqq?.percentChange)}`}>{pct(qqq?.percentChange)}</div><p>珍珠白市场终端 · 粉色为上涨 · 浅蓝为下跌</p></div><div className="heroArt"><MiniSpark seed={4} positive={(qqq?.percentChange||0)>=0}/><div className="orbital o1"/><div className="orbital o2"/></div></section>
    <section className="stockRail">{stocks.slice(0,14).map((x,i)=><button key={x.symbol} className={`stockCard glass press ${selected===x.symbol?"active":""}`} onClick={()=>setSelected(x.symbol)}><div><b>{x.symbol}</b><span className={c(x.percentChange)}>{pct(x.percentChange)}</span></div><strong><Num value={x.price}/></strong><small>{x.name}</small><MiniSpark seed={i} positive={x.percentChange>=0}/></button>)}</section>
    <section className="layout">
      <div className="panel glass sectors"><header><div><span className="eyebrow">TEN SECTORS</span><h2>十大板块温度</h2></div><small>ETF代理</small></header><div className="sectorTiles">{sector10.map((x,i)=><button key={x.symbol} className={`sector press ${c(x.percentChange)}`} onClick={()=>setSelected(x.symbol)}><span>{String(i+1).padStart(2,"0")}</span><b>{x.name}</b><strong>{pct(x.percentChange)}</strong><small>{x.symbol}</small></button>)}</div></div>
      <div className="panel glass movers"><header><div><span className="eyebrow">TODAY'S MOVERS</span><h2>涨跌前五</h2></div><small>科技观察池</small></header><div className="moverCols"><div><h3>上涨 TOP 5</h3>{topUp.map((x,i)=><button className="mover press" onClick={()=>setSelected(x.symbol)} key={x.symbol}><i>{i+1}</i><span><b>{x.symbol}</b><small>{x.name}</small></span><strong className="up">{pct(x.percentChange)}</strong></button>)}</div><div><h3>下跌 TOP 5</h3>{topDn.map((x,i)=><button className="mover press" onClick={()=>setSelected(x.symbol)} key={x.symbol}><i>{i+1}</i><span><b>{x.symbol}</b><small>{x.name}</small></span><strong className="down">{pct(x.percentChange)}</strong></button>)}</div></div></div>
      <div className="panel glass macro"><header><div><span className="eyebrow">MACRO SIGNALS</span><h2>科技风向标</h2></div></header><div className="macroList">{macro.map((x,i)=><button key={x.symbol} className="macroRow press" onClick={()=>setSelected(x.symbol)}><span className={`macroIcon m${i}`}>{x.symbol.slice(0,2)}</span><div><b>{x.name}</b><small>{x.symbol}</small></div><strong className={c(x.percentChange)}>{pct(x.percentChange)}</strong></button>)}</div></div>
      <div className="panel glass asia"><header><div><span className="eyebrow">ASIA ROTATION</span><h2>{ag.name}</h2><small>{ag.sub}</small></div><div className="dots">{asiaGroups.map((_,i)=><button onClick={()=>setTab(i)} className={tab===i?"on":""} key={i}/>)}</div></header><div className="asiaStage" key={tab}>{asiaRows.length?asiaRows.map(x=><div className="asiaRow" key={x.symbol}><span><b>{x.name}</b><small>{x.symbol}</small></span><strong className={c(x.percentChange)}>{pct(x.percentChange)}</strong></div>):<div className="loading">等待轮询到该市场…</div>}</div></div>
      <div className="panel glass liquidity"><header><div><span className="eyebrow">LIQUIDITY MORPH</span><h2>成交量流体</h2></div><small>面积≈成交活跃度</small></header><div className="blobField">{stocks.slice(0,12).map((x,i)=>{const s=.72+(x.volume/maxVol)*.8;return <button key={x.symbol} onClick={()=>setSelected(x.symbol)} className={`blob press ${c(x.percentChange)}`} style={{"--s":s,"--r1":`${28+(i*13)%38}%`,"--r2":`${33+(i*17)%34}%`,"--rot":`${(i%2?1:-1)*(i*7)}deg`}}><b>{x.symbol}</b><small>{cf.format(x.volume||0)}</small></button>})}</div></div>
    </section>
    <section className="chartPanel glass"><header><div><span className="eyebrow">INTERACTIVE PRICE ACTION</span><h2>{selected} · 价格行为</h2><small>真实 OHLC · 可拖动 · 可指向读取</small></div><div className="rangeTabs">{ranges.map(([id,label])=><button className={`press ${range===id?"on":""}`} key={id} onClick={()=>setRange(id)}>{label}</button>)}</div></header><InteractiveChart data={chart} range={range}/></section>
    <footer>数据：Twelve Data · 部分指数/商品采用可交易 ETF 代理，避免把代理价格误标成官方指数点位。</footer>
  </main>
}
createRoot(document.getElementById("root")).render(<App/>);