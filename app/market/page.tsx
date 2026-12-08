"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PageHeading } from "@/components/ui";
import { useI18n } from "@/components/i18n-provider";
import { createRecordId } from "@/lib/record-id";
import { feeFor } from "@/lib/market-math";
import type { Locale } from "@/lib/i18n";

type Identity = { ticker:string|null; source:string };
type Item = Identity & { names:Record<Locale,string>|null; enabled:boolean; symbol:string; name:string; sector:string; kind:"STOCK"|"BOND"; price:string; maturityMonth:number; couponBps:number };
type Data = { market:Item[]; chart:{date:string; value:string}[]; cash:string; startingCash:string; feeBps:number; realizedPnl:string;
  positions:{symbol:string;quantity:number;value:string;cost:string;sector:string}[];
  orders:{id:string;symbol:string;isBuy:boolean;quantity:number;price:string;fee:string;realizedPnl:string|null;createdAt:string;instrument:Identity}[];
  payments:{symbol:string;period:number;amount:string;principal:boolean;instrument:Identity}[] };
const words = {
  title:["Виртуалды нарық","Виртуальный рынок","Virtual market"],
  disclaimer:["Оқу симуляциясы. Инвестициялық кеңес емес.","Учебная симуляция. Не инвестиционная рекомендация.","Educational simulation. Not investment advice."],
  cash:["Виртуалды ақша","Виртуальные деньги","Virtual cash"], portfolio:["Портфель","Портфель","Portfolio"],
  value:["Портфель құны","Стоимость портфеля","Portfolio value"], profit:["Пайда немесе шығын","Прибыль или убыток","Gain or loss"],
  search:["Аты немесе тикері","Название или тикер","Name or ticker"], all:["Барлығы","Все","All"],
  stocks:["Акциялар","Акции","Stocks"], bonds:["Облигациялар","Облигации","Bonds"],
  sort:["Сұрыптау","Сортировка","Sort"], symbol:["Тикер","Тикер","Ticker"], price:["Баға","Цена","Price"],
  buy:["Сатып алу","Купить","Buy"], sell:["Сату","Продать","Sell"], quantity:["Саны","Количество","Quantity"],
  sellAll:["Барлығын сату","Продать всё","Sell all"],
  realized:["Іске асқан пайда немесе шығын","Реализованная прибыль или убыток","Realized gain or loss"],
  unrealized:["Іске аспаған пайда немесе шығын","Нереализованная прибыль или убыток","Unrealized gain or loss"],
  historyEmpty:["Тапсырыс тарихы әлі бос.","История заявок пока пуста.","Order history is empty."],
  paymentsEmpty:["Купон немесе өтеу жазбасы әзірге жоқ.","Выплат купонов или погашения пока нет.","There are no coupon or maturity payments yet."],
  fee:["Комиссия","Комиссия","Fee"], total:["Жалпы","Итого","Total"], submit:["Виртуалды тапсырыс","Виртуальная заявка","Virtual order"],
  success:["Тапсырыс орындалды","Заявка исполнена","Order filled"], failure:["Операция орындалмады. Ақша мен құрал санын тексеріңіз.","Операция не выполнена. Проверьте деньги и количество.","Operation failed. Check cash and holdings."], serverFailure:["Нарық деректерін жүктеу мүмкін болмады. Қайталап көріңіз.","Не удалось загрузить данные рынка. Попробуйте ещё раз.","Market data could not load. Try again."],
  history:["Тапсырыстар","История заявок","Orders"], payments:["Купон және өтеу","Купоны и погашение","Coupons and maturity"],
  driverStock:["Баға ойдан шығарылған бағыт пен сценарий бойынша өзгереді.","Цена меняется по условному тренду и сценарию.","Price follows a fictional trend and scenario."],
  driverBond:["Баға болашақ купондар мен өтеу сомасынан есептеледі.","Цена рассчитывается из будущих купонов и погашения.","Price reflects discounted future coupons and principal."],
  concentration:["Бір құралға тәуелділік жоғары. Басқа оқу құралдарымен салыстырыңыз.","Портфель зависит от одного инструмента. Сравните учебные инструменты.","This portfolio depends on one instrument. Compare educational assets."],
  portfolioMix:["Портфель құрамы","Состав портфеля","Portfolio allocation"],
  portfolioEmpty:["Портфельде әзірге виртуалды қаражат жоқ.","В портфеле пока нет виртуальных средств.","There is no virtual cash in the portfolio yet."],
  sources:["Нақты нарықты зерттеу сілтемелері","Ссылки для изучения реального рынка","Links to explore the real market"],
  sourcesNote:["KASE сілтемелерінен каталог пен биржаның жария деректерін аша аласыз. Qarjy виртуалды бағаларды оқу моделінен есептейді.","По ссылкам KASE открываются каталог и опубликованные биржевые данные. Виртуальные цены Qarjy рассчитывает учебная модель.","Use the KASE links for the exchange catalog and published data. Qarjy uses an educational model to generate virtual prices."],
  shareSource:["KASE: акциялар тізімі","KASE: список акций","KASE: shares list"],
  bondSource:["KASE: облигациялар тізімі","KASE: список облигаций","KASE: bonds list"],
  pricesSource:["KASE: бағалы қағаздардың нарықтық бағалары","KASE: рыночные цены ценных бумаг","KASE: securities market prices"],
  kaseResults:["KASE каталогы","Каталог KASE","KASE catalog"],
  kaseSnapshot:["KASE акциялары мен облигацияларының офлайн іріктемесі","Офлайн-подборка акций и облигаций KASE","Offline selection of KASE shares and bonds"],
  kaseLive:["KASE каталогындағы акциялар мен облигациялар","Акции и облигации из каталога KASE","Shares and bonds in the KASE catalog"],
  kaseEmpty:["Сәйкес құрал табылмады.","Инструменты не найдены.","No matching instruments."],
  kaseFailed:["Каталог жүктелмеді. KASE сайтынан қарап көріңіз.","Каталог не загрузился. Откройте сайт KASE.","Catalog unavailable. Try the KASE website."],
  kaseOpen:["KASE каталогын ашу","Открыть каталог KASE","Open KASE catalog"],
  practice:["Виртуалды портфельде сынау","Попробовать в виртуальном портфеле","Try in virtual portfolio"],
  practiceNote:["Модельдік баға, нақты баға белгіленімі емес","Модельная цена, не реальная котировка","Simulated price, not a real quote"],
  practiceFailed:["Оқу құралы ашылмады. Қайталап көріңіз.","Не удалось открыть учебный инструмент. Попробуйте ещё раз.","Could not open the practice instrument. Try again."],
};
export default function Market() {
  const {locale,t}=useI18n(), language=locale==="kk"?0:locale==="ru"?1:2;
  const label=(key:keyof typeof words)=>words[key][language];
  const kaseLocale=language===0?"kz":language===1?"ru":"en";
  const [data,setData]=useState<Data|null>(null),[symbol,setSymbol]=useState(""),[search,setSearch]=useState(""),[kind,setKind]=useState(""),[sort,setSort]=useState("symbol");
  const [range,setRange]=useState(30),[quantity,setQuantity]=useState("1"),[buy,setBuy]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<false|"order"|"server">(false),[success,setSuccess]=useState(false);
  const intent=useRef<{payload:string;id:string}|null>(null);
  const orderPending=useRef(false);
  const refreshId=useRef(0);
  const kaseQuery=search.trim();
  const [kase,setKase]=useState<{query:string; locale:string; kind:string; items:{ticker:string;name:string;kind:"STOCK"|"BOND";isin?:string}[]; mode?:"snapshot"|"live"; failed:boolean}|null>(null);
  const [practiceBusy,setPracticeBusy]=useState(false);
  const [practiceError,setPracticeError]=useState(false);
  const orderForm=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(kaseQuery.length<2)return;
    const controller=new AbortController();
    const timer=setTimeout(async ()=>{
      try {
        const response=await fetch("/api/market/kase?"+new URLSearchParams({q:kaseQuery,lang:locale,kind}),{signal:controller.signal});
        if(!response.ok)throw new Error();
        const {items,mode}=await response.json();
        if(!controller.signal.aborted)setKase({query:kaseQuery,locale,kind,items,mode,failed:false});
      } catch {
        if(!controller.signal.aborted)setKase({query:kaseQuery,locale,kind,items:[],failed:true});
      }
    },350);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[kaseQuery,locale,kind]);
  const refresh=useCallback(async(selected:string,signal?:AbortSignal)=>{
    const id=++refreshId.current;
    const r=await fetch("/api/market"+(selected?"?symbol="+encodeURIComponent(selected):""),{signal,cache:"no-store"});
    if(!r.ok)throw Error();
    const value=await r.json(); if(!signal?.aborted&&refreshId.current===id)setData(value);
  },[]);
  useEffect(()=>{const c=new AbortController();
    fetch("/api/market",{signal:c.signal,method:"POST",headers:{"Content-Type":"application/json"},body:'{"action":"sync"}'})
      .then(r=>{if(!r.ok)throw Error();return refresh("",c.signal);}).catch(()=>{if(!c.signal.aborted)setError("server");});
    return()=>c.abort();
  },[refresh]);
  function money(v:string|bigint) {const n=BigInt(v), x=n<0n?-n:n, f=new Intl.NumberFormat(locale),sep=f.formatToParts(1.1).find(p=>p.type==="decimal")?.value??".";
    return (n<0n?"−":"")+f.format(x/100n)+sep+String(x%100n).padStart(2,"0")+" ₸";
  }
  const instrument=data?.market.find(i=>i.symbol===symbol);
  const heldQuantity=data?.positions.find(position=>position.symbol===symbol)?.quantity??0;
  const parseQuantity=(value:string)=>/^\d{1,6}$/.test(value)&&Number(value)>0&&Number(value)<=(buy?10000:100000)?Number(value):0;
  const count=parseQuantity(quantity);
  const gross=instrument?BigInt(instrument.price)*BigInt(count):0n,fee=feeFor(gross,data?.feeBps??0);
  const value=(data?.positions??[]).reduce((n,p)=>n+BigInt(p.value),BigInt(data?.cash??"0"));
  const displayTicker=(symbol:string)=>data?.market.find(item=>item.symbol===symbol)?.ticker??symbol;
  const displayName=(item:Item)=>item.names?.[locale]??item.name;
  const portfolioParts=[{key:"cash",name:label("cash"),amount:BigInt(data?.cash??"0")},...(data?.positions??[]).map(p=>({key:p.symbol,name:displayTicker(p.symbol),amount:BigInt(p.value)}))].filter(p=>p.amount>0n);
  const circumference=2*Math.PI*47,circumferenceUnits=BigInt(Math.round(circumference*1_000_000));
  let chartProgress=0n;
  const portfolioSegments=portfolioParts.map((part,index)=>{
    const size=index===portfolioParts.length-1?circumferenceUnits-chartProgress:part.amount*circumferenceUnits/value;
    const offset=chartProgress;chartProgress+=size;
    return {...part,dash:Number(size)/1_000_000,offset:-Number(offset)/1_000_000,percentTenths:Number((part.amount*1_000n+value/2n)/value)};
  });
  const palette=["#166534","#0f766e","#1d4ed8","#a16207","#7e22ce","#be123c","#475569"];
  function percent(tenths:number){return new Intl.NumberFormat(locale,{minimumFractionDigits:1,maximumFractionDigits:1}).format(tenths/10)+"%";}
  const list=(data?.market??[]).filter(i=>(!kind||i.kind===kind)&&(displayTicker(i.symbol)+" "+displayName(i)).toLocaleLowerCase().includes(kaseQuery.toLocaleLowerCase()));
  if(sort==="price")list.sort((a,b)=>BigInt(a.price)<BigInt(b.price)?-1:BigInt(a.price)>BigInt(b.price)?1:a.symbol.localeCompare(b.symbol));
  const chart=data?.chart.slice(-range)??[], maximum=chart.reduce((m,x)=>BigInt(x.value)>m?BigInt(x.value):m,1n);
  const points=chart.map((x,i)=>Math.round(i*400/Math.max(1,chart.length-1))+","+(120-Number(BigInt(x.value)*112n/maximum))).join(" ");
  async function openPractice(ticker:string) {
    if(practiceBusy || busy)return;
    setPracticeBusy(true);
    setPracticeError(false);
    try {
      const response=await fetch("/api/market",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"practice",ticker}),
      });
      if(!response.ok)throw new Error();
      const {symbol:practiceSymbol}=await response.json() as {symbol:string};
      await refresh(practiceSymbol);
      setSymbol(practiceSymbol);
      setBuy(true);
      setQuantity("1");
      setSuccess(false);
    } catch {
      setPracticeError(true);
    } finally {
      setPracticeBusy(false);
    }
  }
  async function submit(rawQuantity: string) {
    const submitted = parseQuantity(rawQuantity);
    if(!instrument||!submitted||orderPending.current||(buy&&!instrument.enabled)||(!buy&&submitted>heldQuantity))return;
    orderPending.current=true;
    setBusy(true);setError(false);setSuccess(false);
    const order={symbol,isBuy:buy,quantity:submitted},payload=JSON.stringify(order),id=intent.current?.payload===payload?intent.current.id:createRecordId();
    intent.current={payload,id};
    let serverFailure = false;
    try {const r=await fetch("/api/market",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...order,id})});
      if(!r.ok){serverFailure=r.status>=500;setError(serverFailure?"server":"order");throw Error();}
      await refresh(symbol);intent.current=null;setSuccess(true);
    }catch{if(!serverFailure)setError("order");}finally{orderPending.current=false;setBusy(false);}
  }
  function prepareSale(position: Data["positions"][number], all: boolean) {
    setSymbol(position.symbol); setBuy(false); setQuantity(all ? String(position.quantity) : "1"); setSuccess(false);
    void refresh(position.symbol).catch(() => setError("server"));
    requestAnimationFrame(() => orderForm.current?.querySelector("input")?.focus());
  }
  return <div className="space-y-5">
    <PageHeading title={label("title")}><Link href="/simulations" className="button button-outline">{t("simulations")}</Link></PageHeading>
    <p className="info-note">{label("disclaimer")}</p>
    {!data&&!error&&<p role="status">{t("loading")}</p>}
    {error&&<p role="alert" className="form-error">{label(error === "server" ? "serverFailure" : "failure")} <button type="button" className="text-link" onClick={()=>{setError(false);void refresh(symbol).catch(()=>setError("server"));}}>{t("retryPage")}</button></p>}
    {data&&<>
      <section className="learning-stats"><div className="panel">{label("cash")}<strong>{money(data.cash)}</strong></div><div className="panel">{label("value")}<strong>{money(value)}</strong></div><div className="panel">{label("profit")}<strong>{money(value-BigInt(data.startingCash))}</strong></div><div className="panel">{label("realized")}<strong>{money(data.realizedPnl)}</strong></div></section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel space-y-4"><div className="form-stack"><label>{label("search")}<input maxLength={64} value={search} onChange={e=>setSearch(e.target.value)}/></label>
          <label>{label("sort")}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="symbol">{label("symbol")}</option><option value="price">{label("price")}</option></select></label>
          <label>{t("transactionType")}<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">{label("all")}</option><option value="STOCK">{label("stocks")}</option><option value="BOND">{label("bonds")}</option></select></label></div>
          <ul>{list.map(i=><li className="flex justify-between gap-3 border-b py-2" key={i.symbol}><button className="text-link" type="button" onClick={()=>{setSymbol(i.symbol);void refresh(i.symbol).catch(()=>setError("server"));}}>{displayTicker(i.symbol)} · {displayName(i)}</button><span>{money(i.price)}{i.source==="KASE"&&<small className="block">{label("practiceNote")}</small>}</span></li>)}</ul>
          {kaseQuery.length>=2&&<section className="space-y-2" aria-label={label("kaseResults")}>
            <h2>{label("kaseResults")}</h2>
            <p>{label(kase?.mode==="live"?"kaseLive":"kaseSnapshot")}</p>
            {kase?.query!==kaseQuery||kase.locale!==locale||kase.kind!==kind?<p role="status">{t("loading")}</p>:kase.failed?<p role="status">{label("kaseFailed")}</p>:kase.items.length===0?<p role="status">{label("kaseEmpty")}</p>:
              <ul>{kase.items.map(item=><li className="border-b py-2" key={item.ticker}>
                <strong>{item.ticker}</strong> · {item.name}<br/><small>{label(item.kind==="STOCK"?"stocks":"bonds")}{item.isin&&` · ${item.isin}`}</small>
                <div><button type="button" className="button button-outline" disabled={practiceBusy||busy} onClick={()=>void openPractice(item.ticker)}>{label("practice")}</button></div>
              </li>)}</ul>}
            {practiceError&&<p role="alert" className="form-error">{label("practiceFailed")}</p>}
            <a className="text-link" href={`https://kase.kz/${kaseLocale}/investors/instruments/all/`} target="_blank" rel="noopener noreferrer">{label("kaseOpen")}</a>
          </section>}
        </section>
        {instrument&&<section className="panel space-y-4"><h2>{displayName(instrument)} · {displayTicker(instrument.symbol)}</h2>
          {instrument.source==="KASE"&&<p className="info-note">{label("practiceNote")}</p>}
          <p>{label(instrument.kind==="STOCK"?"stocks":"bonds")}</p><p>{label(instrument.kind==="STOCK"?"driverStock":"driverBond")}</p><Link className="text-link" href="/learn">{t("readLesson")}</Link>
          <div className="flex flex-wrap gap-2">{[[2,"1D"],[7,"1W"],[30,"1M"],[365,label("all")]].map(([n,l])=><button type="button" key={n} className={"button "+(range===n?"button-primary":"button-outline")} onClick={()=>setRange(Number(n))}>{l}</button>)}</div>
          {chart.length>0&&<figure><svg viewBox="0 0 400 130" role="img" aria-label={instrument.source==="KASE"?label("practiceNote"):label("price")} className="w-full text-green-600"><polyline points={points} stroke="currentColor" strokeWidth="3" fill="none"/></svg><figcaption>{chart[0].date} · {money(chart[0].value)} → {chart.at(-1)?.date} · {money(chart.at(-1)!.value)}{instrument.source==="KASE"&&<small className="block">{label("practiceNote")}</small>}</figcaption></figure>}
          <form ref={orderForm} className="form-stack" onSubmit={e=>{e.preventDefault();void submit(String(new FormData(e.currentTarget).get("quantity")??""));}}><label>{t("transactionType")}<select value={String(buy)} onChange={e=>setBuy(e.target.value==="true")}><option value="true">{label("buy")}</option><option value="false">{label("sell")}</option></select></label>
            <label>{label("quantity")}<input type="number" name="quantity" min={1} max={buy?10000:heldQuantity} step={1} required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><p>{label("fee")} {money(fee)} · {label("total")} {money(buy?gross+fee:gross-fee)}</p>{instrument.source==="KASE"&&<small>{label("practiceNote")}</small>}<button className="button button-primary" disabled={busy||practiceBusy||!count||!gross||(buy&&!instrument.enabled)||(!buy&&count>heldQuantity)}>{label("submit")}</button></form>{success&&<p role="status">{label("success")}</p>}
        </section>}
      </div>
      <section className="panel space-y-4"><h2>{label("portfolio")}</h2>{data.positions.length===1&&<p>{label("concentration")}</p>}
        {portfolioSegments.length>0?<div className="grid items-center gap-5 sm:grid-cols-[160px_1fr]">
          <figure className="mx-auto w-40"><svg viewBox="0 0 120 120" role="img" aria-label={label("portfolioMix")+": "+portfolioSegments.map(s=>s.name+" "+percent(s.percentTenths)).join(", ")} className="w-full">
            <circle cx="60" cy="60" r="47" fill="none" stroke="#e2e8f0" strokeWidth="17"/>
            {portfolioSegments.map((segment,index)=><circle key={segment.key} cx="60" cy="60" r="47" fill="none" stroke={palette[index%palette.length]} strokeWidth="17" strokeDasharray={`${segment.dash} ${circumference-segment.dash}`} strokeDashoffset={segment.offset} transform="rotate(-90 60 60)"/>)}
          </svg><figcaption className="sr-only">{label("portfolioMix")}</figcaption></figure>
          <ul className="space-y-2">{portfolioSegments.map((segment,index)=><li key={segment.key} className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{backgroundColor:palette[index%palette.length]}}/><span className="min-w-0 flex-1">{segment.name}</span><strong className="whitespace-nowrap">{money(segment.amount)} · {percent(segment.percentTenths)}</strong></li>)}</ul>
        </div>:<p role="status">{label("portfolioEmpty")}</p>}
        {data.positions.map(p=><div className="flex flex-wrap items-center justify-between gap-2" key={p.symbol}>
          <p>{displayTicker(p.symbol)} · {p.quantity} · {money(p.value)} · {label("unrealized")} {money(BigInt(p.value)-BigInt(p.cost))}{data.market.some(i=>i.symbol===p.symbol&&i.source==="KASE")&&<small className="block">{label("practiceNote")}</small>}</p>
          <div className="flex gap-2"><button type="button" className="button button-outline" disabled={busy||practiceBusy} onClick={()=>prepareSale(p,false)}>{label("sell")}</button>
            <button type="button" className="button button-outline" disabled={busy||practiceBusy} onClick={()=>prepareSale(p,true)}>{label("sellAll")}</button></div>
        </div>)}
      </section>
      <section className="panel space-y-3"><h2>{label("sources")}</h2><p>{label("sourcesNote")}</p><ul className="space-y-2">
        <li><a className="text-link" href={`https://kase.kz/${kaseLocale}/investors/instruments/shares`} target="_blank" rel="noopener noreferrer">{label("shareSource")}</a></li>
        <li><a className="text-link" href={`https://kase.kz/${kaseLocale}/investors/instruments/bonds`} target="_blank" rel="noopener noreferrer">{label("bondSource")}</a></li>
        <li><a className="text-link" href="https://kase.kz/en/information/market-prices" target="_blank" rel="noopener noreferrer">{label("pricesSource")}</a></li>
      </ul></section>
      <section className="panel space-y-3"><h2>{label("history")}</h2>
        {!data.orders.length&&<p>{label("historyEmpty")}</p>}
        {data.orders.map(o=><p key={o.id}>{o.createdAt.slice(0,10)} · {o.instrument.ticker??o.symbol} · {label(o.isBuy?"buy":"sell")} · {o.quantity} × {money(o.price)} · {label("fee")} {money(o.fee)}{o.realizedPnl!==null&&` · ${label("realized")} ${money(o.realizedPnl)}`}{o.instrument.source==="KASE"&&<small className="block">{label("practiceNote")}</small>}</p>)}
        <h3>{label("payments")}</h3>{!data.payments.length&&<p>{label("paymentsEmpty")}</p>}
        {data.payments.map(p=><p key={p.symbol+p.period}>{p.instrument.ticker??p.symbol} · {p.period} · {money(p.amount)}{p.instrument.source==="KASE"&&<small className="block">{label("practiceNote")}</small>}</p>)}
      </section>
    </>}
  </div>;
}
