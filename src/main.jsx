import React,{useEffect,useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import "./styles.css";

const nf = new Intl.NumberFormat("en-US",{maximumFractionDigits:2,minimumFractionDigits:2});
const cf = new Intl.NumberFormat("zh-CN",{notation:"compact",maximumFractionDigits:1});

function pct(v){ return Number.isFinite(v) ? `${v>=0?"+":""}${v.toFixed(2)}%` : "--"; }
function cls(v){ return v>0?"up":v<0?"down":"flat"; }

function AnimatedNumber({value}){
  const [show,setShow]=useState(value);
  useEffect(()=>{
    if(!Number.isFinite(value)) return;
    const from=Number.isFinite(show)?show:value;
    const start=performance.now(), dur=520;
    let raf;
    const tick=t=>{
      const k=Math.min(1,(t-start)/dur);
      const ease=1-Math.pow(1-k,3);
      setShow(from+(value-from)*ease);
      if(k<1) raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return()=>cancelAnimationFrame(raf);
  // eslint-disable-next-line
  },[value]);
  return <>{Number.isFinite(show)?nf.format(show):"--"}</>;
}

function AreaLine({values=[],positive=true}){
  if(values.length<2) return <div className="chartPlaceholder">等待行情…</div>;
  const W=900,H=250,P=12,min=Math.min(...values),max=Math.max(...values);
  const y=v=>P+(max-v)/(max-min||1)*(H-P*2);
  const x=i=>P+i*(W-P*2)/(values.length-1);
  const line=values.map((v,i)=>`${i?"L":"M"} ${x(i)} ${y(v)}`).join(" ");
  const area=`${line} L ${x(values.length-1)} ${H-P} L ${x(0)} ${H-P} Z`;
  return <svg viewBox={`0 0 ${W} ${H}`} className={`area ${positive?"up":"down"}`} preserveAspectRatio="none">
    <defs>
      <linearGradient id="fadeUp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".35"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient>
      <filter id="glow"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    {[.25,.5,.75].map(q=><line key={q} className="grid" x1="0" x2={W} y1={H*q} y2={H*q}/>)}
    <path d={area} fill="url(#fadeUp)"/>
    <path d={line} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" filter="url(#glow)"/>
  </svg>
}

function Candles({values=[]}){
  if(values.length<3) return <div className="chartPlaceholder">正在读取真实日线…</div>;
  const W=980,H=330,P=20,max=Math.max(...values.map(x=>x.high)),min=Math.min(...values.map(x=>x.low));
  const y=v=>P+(max-v)/(max-min||1)*(H-P*2), step=(W-P*2)/values.length;
  return <svg viewBox={`0 0 ${W} ${H}`} className="candles" preserveAspectRatio="none">
    {[.2,.4,.6,.8].map(q=><line key={q} x1="0" x2={W} y1={H*q} y2={H*q} className="grid"/>)}
    {values.map((d,i)=>{const xx=P+i*step+step/2, up=d.close>=d.open;
      return <g key={d.datetime} className={up?"cup":"cdown"}>
        <line x1={xx} x2={xx} y1={y(d.high)} y2={y(d.low)}/>
        <rect x={xx-step*.25} width={step*.5} y={Math.min(y(d.open),y(d.close))} height={Math.max(2,Math.abs(y(d.open)-y(d.close)))} rx="2"/>
      </g>})}
  </svg>
}

function Gauge({value,label}){
  const v=Math.max(0,Math.min(100,value));
  return <div className="gauge">
    <div className="ring" style={{"--p":`${v*3.6}deg`}}><div><b>{Math.round(v)}</b><small>/100</small></div></div>
    <span>{label}</span>
  </div>
}

function App(){
  const [quotes,setQuotes]=useState([]);
  const [selected,setSelected]=useState("NVDA");
  const [chart,setChart]=useState([]);
  const [status,setStatus]=useState("连接真实行情…");
  const [last,setLast]=useState(null);
  const [err,setErr]=useState("");

  const loadMarket=async()=>{
    try{
      const r=await fetch("/api/market");
      const d=await r.json();
      if(!r.ok) throw new Error(d.error||"行情请求失败");
      setQuotes(d.quotes||[]); setLast(new Date(d.fetchedAt));
      setStatus(d.quotes?.some(q=>q.marketOpen)?"美股交易中":"市场已收盘 / 显示最新报价");
      setErr("");
    }catch(e){setErr(e.message);setStatus("行情连接异常")}
  };

  const loadChart=async(sym)=>{
    try{
      const r=await fetch(`/api/chart/${sym}`);
      const d=await r.json();
      if(!r.ok) throw new Error(d.error||"K线请求失败");
      setChart(d.values||[]);
    }catch(e){setErr(e.message)}
  };

  useEffect(()=>{ loadMarket(); const t=setInterval(loadMarket,70000); return()=>clearInterval(t)},[]);
  useEffect(()=>{ loadChart(selected)},[selected]);

  const qqq=quotes.find(q=>q.symbol==="QQQ");
  const stocks=quotes.filter(q=>q.symbol!=="QQQ");
  const selectedQ=quotes.find(q=>q.symbol===selected);
  const breadth=stocks.length?stocks.filter(q=>q.percentChange>0).length/stocks.length*100:50;

  const sectorRows=useMemo(()=>{
    const map={};
    for(const q of stocks){(map[q.sector]??=[]).push(q.percentChange)}
    return Object.entries(map).map(([name,a])=>({name,change:a.reduce((x,y)=>x+y,0)/a.length,count:a.length})).sort((a,b)=>b.change-a.change)
  },[stocks]);

  const volumeRank=[...stocks].sort((a,b)=>b.volume-a.volume);
  const leader=[...stocks].sort((a,b)=>b.percentChange-a.percentChange)[0];
  const laggard=[...stocks].sort((a,b)=>a.percentChange-b.percentChange)[0];
  const momentum=(qqq?.percentChange||0)*18 + (breadth-50)*.55 + 50;
  const regime=(qqq?.percentChange||0)>1 && breadth>60?"风险偏好上升":(qqq?.percentChange||0)<-1&&breadth<40?"风险规避":"结构性博弈";

  const closes=chart.map(x=>x.close);
  const chartChange=closes.length>1?(closes.at(-1)/closes[0]-1)*100:0;

  return <main className="page">
    <div className="aurora a1"/><div className="aurora a2"/><div className="aurora a3"/>
    <nav className="nav glass">
      <div className="brand"><span className="mark">N</span><div><b>NASDAQ PULSE</b><small>REAL MARKET DASHBOARD</small></div></div>
      <div className="navright"><span className="pill"><i className={qqq?.marketOpen?"dot live":"dot"}/>{status}</span><span className="clock">{last?last.toLocaleTimeString("zh-CN",{hour12:false}):"--:--:--"}</span></div>
    </nav>

    {err && <div className="error glass">⚠ {err}　检查项目根目录的 <b>.env</b> 是否已填写 Twelve Data API Key。</div>}

    <section className="hero glass">
      <div className="heroCopy">
        <div className="eyebrow">NASDAQ-100 MARKET PROXY · QQQ</div>
        <h1><AnimatedNumber value={qqq?.price}/></h1>
        <div className="heroRow">
          <span className={`delta ${cls(qqq?.percentChange)}`}>{pct(qqq?.percentChange)}</span>
          <span className="session">真实行情 · Twelve Data</span>
        </div>
        <p>用 QQQ 作为 Nasdaq-100 的实时交易代理，避免把受授权限制的 NDX 官方指数值伪装成免费实时数据。</p>
      </div>
      <div className="heroVisual">
        <AreaLine values={closes.length?closes:quotes.map((q,i)=>(qqq?.price||100)*(1+(i-3)*.002))} positive={(qqq?.percentChange||0)>=0}/>
        <div className="heroStats">
          <div><span>日内高</span><b>{qqq?nf.format(qqq.high):"--"}</b></div>
          <div><span>日内低</span><b>{qqq?nf.format(qqq.low):"--"}</b></div>
          <div><span>成交量</span><b>{qqq?cf.format(qqq.volume):"--"}</b></div>
        </div>
      </div>
    </section>

    <section className="tickerStrip">
      {stocks.map(q=><button key={q.symbol} onClick={()=>setSelected(q.symbol)} className={`ticker glass ${selected===q.symbol?"active":""}`}>
        <div className="tickerTop"><b>{q.symbol}</b><span className={cls(q.percentChange)}>{pct(q.percentChange)}</span></div>
        <strong><AnimatedNumber value={q.price}/></strong>
        <small>{q.name}</small>
        <div className="range"><i style={{left:`${Math.max(3,Math.min(97,(q.price-q.low)/(q.high-q.low||1)*100))}%`}}/></div>
      </button>)}
    </section>

    <section className="dashboard">
      <div className="panel glass heat">
        <header><div><span className="kicker">SECTOR FLOW</span><h2>板块脉冲</h2></div><span className="sub">按当前重点股等权</span></header>
        <div className="sectorGrid">
          {sectorRows.map((s,i)=><div key={s.name} className={`sectorTile ${cls(s.change)}`} style={{"--strength":Math.min(1,.22+Math.abs(s.change)/4)}}>
            <span>{String(i+1).padStart(2,"0")}</span><b>{s.name}</b><strong>{pct(s.change)}</strong><small>{s.count} 个样本</small>
          </div>)}
        </div>
      </div>

      <div className="panel glass breadth">
        <header><div><span className="kicker">MARKET BREADTH</span><h2>市场体感</h2></div></header>
        <Gauge value={breadth} label="上涨广度"/>
        <div className="breadthBars">
          <div><span>上涨</span><b>{stocks.filter(x=>x.percentChange>0).length}</b></div>
          <div><span>下跌</span><b>{stocks.filter(x=>x.percentChange<0).length}</b></div>
        </div>
        <div className="regime">{regime}</div>
      </div>

      <div className="panel glass liquidity">
        <header><div><span className="kicker">LIQUIDITY MAP</span><h2>成交量体量</h2></div><span className="sub">比静态市值更适合盘中</span></header>
        <div className="volumeCloud">
          {volumeRank.map((q,i)=>{
            const max=volumeRank[0]?.volume||1;
            const scale=.8 + (q.volume/max)*.9;
            return <div key={q.symbol} className={`orb ${cls(q.percentChange)}`} style={{"--s":scale}}>
              <b>{q.symbol}</b><small>{cf.format(q.volume)}</small>
            </div>
          })}
        </div>
      </div>

      <div className="panel glass intel">
        <header><div><span className="kicker">MARKET INTELLIGENCE</span><h2>盘面判断</h2></div><span className="signal">AUTO</span></header>
        <div className={`bigSignal ${cls(qqq?.percentChange)}`}>{(qqq?.percentChange||0)>=0?"↗":"↘"}</div>
        <h3>{leader?`${leader.sector}成为当前强势方向`:"等待数据"}</h3>
        <p>{leader && laggard ? `重点股中 ${leader.symbol} 领涨 ${pct(leader.percentChange)}，${laggard.symbol} 表现最弱 ${pct(laggard.percentChange)}。上涨广度为 ${Math.round(breadth)}%，当前更接近“${regime}”。`: "正在生成基于真实行情的结构判断。"}</p>
        <div className="intelMini"><span>强势核心 <b>{leader?.symbol||"--"}</b></span><span>弱势核心 <b>{laggard?.symbol||"--"}</b></span></div>
      </div>
    </section>

    <section className="chartPanel glass">
      <header>
        <div><span className="kicker">60D PRICE ACTION</span><h2>{selectedQ?.name||selected} · 日线</h2><p>真实 OHLC · 点击上方股票切换</p></div>
        <div className="chartMeta"><span>60日区间</span><b className={cls(chartChange)}>{pct(chartChange)}</b></div>
      </header>
      <Candles values={chart}/>
    </section>

    <footer>
      <span>NASDAQ PULSE v2</span>
      <span>行情源：Twelve Data · 默认约 70 秒刷新 · 日线缓存 15 分钟</span>
      <span>QQQ 是 Nasdaq-100 ETF 代理，不等同于 NDX 官方指数点位</span>
    </footer>
  </main>
}
createRoot(document.getElementById("root")).render(<App/>);
