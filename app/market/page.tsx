"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeading } from "@/components/ui";
import { useI18n } from "@/components/i18n-provider";
import { createRecordId } from "@/lib/record-id";
import { feeFor } from "@/lib/market-math";

type Item = { symbol:string; name:string; sector:string; kind:"STOCK"|"BOND"; price:string; maturityMonth:number; couponBps:number };
type Data = { market:Item[]; chart:{date:string; value:string}[]; cash:string; startingCash:string; feeBps:number;
  positions:{symbol:string;quantity:number;value:string;cost:string;sector:string}[];
  orders:{id:string;symbol:string;isBuy:boolean;quantity:number;price:string;fee:string;createdAt:string}[];
  payments:{symbol:string;period:number;amount:string;principal:boolean}[] };
const words = {
  title:["Виртуалды нарық","Виртуальный рынок","Virtual market"],
  disclaimer:["Оқу симуляциясы. Инвестициялық кеңес емес.","Учебная симуляция. Не инвестиционная рекомендация.","Educational simulation. Not investment advice."],
  cash:["Виртуалды ақша","Виртуальные деньги","Virtual cash"], portfolio:["Портфель","Портфель","Portfolio"],
  value:["Портфель құны","Стоимость портфеля","Portfolio value"], profit:["Пайда немесе шығын","Прибыль или убыток","Gain or loss"],
  search:["Аты немесе тикері","Название или тикер","Name or ticker"], all:["Барлығы","Все","All"],
  stocks:["Акциялар","Акции","Stocks"], bonds:["Облигациялар","Облигации","Bonds"],
  sort:["Сұрыптау","Сортировка","Sort"], symbol:["Тикер","Тикер","Ticker"], price:["Баға","Цена","Price"],
  buy:["Сатып алу","Купить","Buy"], sell:["Сату","Продать","Sell"], quantity:["Саны","Количество","Quantity"],
  fee:["Комиссия","Комиссия","Fee"], total:["Жалпы","Итого","Total"], submit:["Виртуалды тапсырыс","Виртуальная заявка","Virtual order"],
  success:["Тапсырыс орындалды","Заявка исполнена","Order filled"], failure:["Операция орындалмады. Ақша мен құрал санын тексеріңіз.","Операция не выполнена. Проверьте деньги и количество.","Operation failed. Check cash and holdings."],
  history:["Тапсырыстар","История заявок","Orders"], payments:["Купон және өтеу","Купоны и погашение","Coupons and maturity"],
  driverStock:["Баға ойдан шығарылған бағыт пен сценарий бойынша өзгереді.","Цена меняется по условному тренду и сценарию.","Price follows a fictional trend and scenario."],
  driverBond:["Баға болашақ купондар мен өтеу сомасынан есептеледі.","Цена рассчитывается из будущих купонов и погашения.","Price reflects discounted future coupons and principal."],
  concentration:["Бір құралға тәуелділік жоғары. Басқа оқу құралдарымен салыстырыңыз.","Портфель зависит от одного инструмента. Сравните учебные инструменты.","This portfolio depends on one instrument. Compare educational assets."],
};
export default function Market() {
  const {locale,t}=useI18n(), language=locale==="kk"?0:locale==="ru"?1:2;
  const label=(key:keyof typeof words)=>words[key][language];
  const [data,setData]=useState<Data|null>(null),[symbol,setSymbol]=useState(""),[search,setSearch]=useState(""),[kind,setKind]=useState(""),[sort,setSort]=useState("symbol");
  const [range,setRange]=useState(30),[quantity,setQuantity]=useState("1"),[buy,setBuy]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(false),[success,setSuccess]=useState(false);
  const [intent,setIntent]=useState<{payload:string;id:string}|null>(null);
  const refresh=useCallback(async(selected:string,signal?:AbortSignal)=>{
    const r=await fetch("/api/market"+(selected?"?symbol="+encodeURIComponent(selected):""),{signal,cache:"no-store"});
    if(!r.ok)throw Error();
    const value=await r.json(); if(!signal?.aborted)setData(value);
  },[]);
  useEffect(()=>{const c=new AbortController();
    fetch("/api/market",{signal:c.signal,method:"POST",headers:{"Content-Type":"application/json"},body:'{"action":"sync"}'})
      .then(r=>{if(!r.ok)throw Error();return refresh("",c.signal);}).catch(()=>{if(!c.signal.aborted)setError(true);});
    return()=>c.abort();
  },[refresh]);
  function money(v:string|bigint) {const n=BigInt(v), x=n<0n?-n:n, f=new Intl.NumberFormat(locale),sep=f.formatToParts(1.1).find(p=>p.type==="decimal")?.value??".";
    return (n<0n?"−":"")+f.format(x/100n)+sep+String(x%100n).padStart(2,"0")+" ₸";
  }
  const instrument=data?.market.find(i=>i.symbol===symbol);
  const count=/^\d{1,5}$/.test(quantity)&&Number(quantity)>0&&Number(quantity)<=10000?Number(quantity):0;
  const gross=instrument?BigInt(instrument.price)*BigInt(count):0n,fee=feeFor(gross,data?.feeBps??0);
  const value=(data?.positions??[]).reduce((n,p)=>n+BigInt(p.value),BigInt(data?.cash??"0"));
  const list=(data?.market??[]).filter(i=>(!kind||i.kind===kind)&&(i.symbol+" "+i.name).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  if(sort==="price")list.sort((a,b)=>BigInt(a.price)<BigInt(b.price)?-1:BigInt(a.price)>BigInt(b.price)?1:a.symbol.localeCompare(b.symbol));
  const chart=data?.chart.slice(-range)??[], maximum=chart.reduce((m,x)=>BigInt(x.value)>m?BigInt(x.value):m,1n);
  const points=chart.map((x,i)=>Math.round(i*400/Math.max(1,chart.length-1))+","+(120-Number(BigInt(x.value)*112n/maximum))).join(" ");
  async function submit() {
    if(!instrument||!count||busy)return;
    setBusy(true);setError(false);setSuccess(false);
    const order={symbol,isBuy:buy,quantity:count},payload=JSON.stringify(order),id=intent?.payload===payload?intent.id:createRecordId();
    setIntent({payload,id});
    try {const r=await fetch("/api/market",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...order,id})});
      if(!r.ok)throw Error();await refresh(symbol);setIntent(null);setSuccess(true);
    }catch{setError(true);}finally{setBusy(false);}
  }
  return <div className="space-y-5">
    <PageHeading title={label("title")}><Link href="/simulations" className="button button-outline">{t("simulations")}</Link></PageHeading>
    <p className="info-note">{label("disclaimer")}</p>
    {!data&&!error&&<p role="status">{t("loading")}</p>}
    {error&&<p role="alert" className="form-error">{label("failure")} <button type="button" className="text-link" onClick={()=>{setError(false);void refresh(symbol).catch(()=>setError(true));}}>{t("retryPage")}</button></p>}
    {data&&<>
      <section className="learning-stats"><div className="panel">{label("cash")}<strong>{money(data.cash)}</strong></div><div className="panel">{label("value")}<strong>{money(value)}</strong></div><div className="panel">{label("profit")}<strong>{money(value-BigInt(data.startingCash))}</strong></div></section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel space-y-4"><div className="form-stack"><label>{label("search")}<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
          <label>{label("sort")}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="symbol">{label("symbol")}</option><option value="price">{label("price")}</option></select></label>
          <label>{t("transactionType")}<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">{label("all")}</option><option value="STOCK">{label("stocks")}</option><option value="BOND">{label("bonds")}</option></select></label></div>
          <ul>{list.map(i=><li className="flex justify-between gap-3 border-b py-2" key={i.symbol}><button className="text-link" type="button" onClick={()=>{setSymbol(i.symbol);void refresh(i.symbol).catch(()=>setError(true));}}>{i.symbol} · {i.name}</button><span>{money(i.price)}</span></li>)}</ul>
        </section>
        {instrument&&<section className="panel space-y-4"><h2>{instrument.name} · {instrument.symbol}</h2><p>{instrument.sector} · {label(instrument.kind==="STOCK"?"stocks":"bonds")}</p><p>{label(instrument.kind==="STOCK"?"driverStock":"driverBond")}</p><Link className="text-link" href="/learn">{t("readLesson")}</Link>
          <div className="flex flex-wrap gap-2">{[[2,"1D"],[7,"1W"],[30,"1M"],[365,label("all")]].map(([n,l])=><button type="button" key={n} className={"button "+(range===n?"button-primary":"button-outline")} onClick={()=>setRange(Number(n))}>{l}</button>)}</div>
          {chart.length>0&&<figure><svg viewBox="0 0 400 130" role="img" aria-label={label("price")} className="w-full text-green-600"><polyline points={points} stroke="currentColor" strokeWidth="3" fill="none"/></svg><figcaption>{chart[0].date} · {money(chart[0].value)} → {chart.at(-1)?.date} · {money(chart.at(-1)!.value)}</figcaption></figure>}
          <form className="form-stack" onSubmit={e=>{e.preventDefault();void submit();}}><label>{t("transactionType")}<select value={String(buy)} onChange={e=>setBuy(e.target.value==="true")}><option value="true">{label("buy")}</option><option value="false">{label("sell")}</option></select></label>
            <label>{label("quantity")}<input type="number" min={1} max={10000} required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><p>{label("fee")} {money(fee)} · {label("total")} {money(buy?gross+fee:gross-fee)}</p><button className="button button-primary" disabled={busy||!count||!gross}>{label("submit")}</button></form>{success&&<p role="status">{label("success")}</p>}
        </section>}
      </div>
      <section className="panel space-y-3"><h2>{label("portfolio")}</h2>{data.positions.length===1&&<p>{label("concentration")}</p>}{data.positions.map(p=><div key={p.symbol}><p>{p.symbol} · {p.sector} · {p.quantity} · {money(p.value)} · {label("profit")} {money(BigInt(p.value)-BigInt(p.cost))}</p><progress className="w-full" max={100} value={value>0n?Number(BigInt(p.value)*100n/value):0}/></div>)}</section>
      <section className="panel space-y-3"><h2>{label("history")}</h2>{data.orders.map(o=><p key={o.id}>{o.createdAt.slice(0,10)} · {o.symbol} · {label(o.isBuy?"buy":"sell")} · {o.quantity} × {money(o.price)}</p>)}<h3>{label("payments")}</h3>{data.payments.map(p=><p key={p.symbol+p.period}>{p.symbol} · {p.period} · {money(p.amount)}</p>)}</section>
    </>}
  </div>;
}
