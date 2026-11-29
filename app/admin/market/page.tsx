"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Modal, PageHeading } from "@/components/ui";
type Item={symbol:string;name:string;sector:string;kind:"STOCK"|"BOND";basePrice:string;seed:number;driftBps:number;swingBps:number;couponBps:number;yieldBps:number;maturityMonth:number;enabled:boolean};
type Portfolio={userId:string;name:string;isDemo:boolean;cash:string;value:string;profit:string;positions:{symbol:string;quantity:number;cost:string}[]};
type Scenario={id:string;name:string;startsAt:string;endsAt:string;stockBps:number;yieldBps:number};
const txt={
 leaderboard:["Портфельдер","Портфели","Portfolios"],demo:["Сынақ","Демо","Demo"],cash:["Виртуалды ақша","Виртуальные деньги","Virtual cash"],profit:["Нәтиже","Результат","Result"],
 title:["Оқу нарығын басқару","Управление учебным рынком","Manage educational market"], disclaimer:["Оқу симуляциясы. Инвестициялық кеңес емес.","Учебная симуляция. Не инвестиционная рекомендация.","Educational simulation. Not investment advice."],
 settings:["Нарық параметрлері","Настройки рынка","Market settings"],capital:["Бастапқы сома, тиын","Начальный капитал, тиыны","Starting cash, minor units"],fee:["Комиссия, базистік пункт","Комиссия, базисные пункты","Fee, basis points"],
 add:["Құрал қосу","Добавить инструмент","Add instrument"], edit:["Өңдеу","Изменить","Edit"], name:["Атауы","Название","Name"],sector:["Сектор","Сектор","Sector"],
 price:["Базалық баға, тиын","Базовая цена, тиыны","Base price, minor units"],kind:["Түрі","Вид","Kind"], maturity:["Өтеу кезеңі","Период погашения","Maturity period"],
 seed:["Seed","Seed","Seed"], drift:["Айлық тренд, б.п.","Месячный тренд, б.п.","Monthly drift, bps"], swing:["Ауытқу, б.п.","Колебание, б.п.","Variation, bps"],
 coupon:["Купон, б.п.","Купон, б.п.","Coupon, bps"],yield:["Дисконт, б.п.","Дисконт, б.п.","Yield, bps"],enabled:["Қолжетімді","Доступен","Enabled"],yes:["Иә","Да","Yes"],no:["Жоқ","Нет","No"],
 scenario:["Сценарий қосу","Добавить сценарий","Add scenario"], start:["Басталуы","Начало","Starts"],end:["Аяқталуы","Окончание","Ends"],
 stockMove:["Акция өзгерісі, б.п.","Изменение акций, б.п.","Stock change, bps"],yieldMove:["Табыстылық өзгерісі, б.п.","Изменение доходности, б.п.","Yield change, bps"],
 error:["Операция орындалмады. Деректерді және рұқсатты тексеріңіз.","Операция не выполнена. Проверьте данные и права.","Operation failed. Check data and permissions."],
 saved:["Сақталды","Сохранено","Saved"], list:["Құралдар","Инструменты","Instruments"]
};
const fresh=():Item=>({symbol:"",name:"",sector:"",kind:"STOCK",basePrice:"100000",seed:1,driftBps:0,swingBps:100,couponBps:0,yieldBps:0,maturityMonth:0,enabled:true});
export default function AdminMarket(){
 const {locale,t}=useI18n(), lang=locale==="kk"?0:locale==="ru"?1:2;
 const tr=(key:keyof typeof txt)=>txt[key][lang];
 const [items,setItems]=useState<Item[]|null>(null),[portfolios,setPortfolios]=useState<Portfolio[]>([]),[scenarios,setScenarios]=useState<Scenario[]>([]),[initialCash,setCash]=useState("10000000"),[feeBps,setFee]=useState(25);
 const [edit,setEdit]=useState<Item|null>(null),[original,setOriginal]=useState(false),[scenario,setScenario]=useState(false),[error,setError]=useState(false),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{const r=await fetch("/api/admin/market",{cache:"no-store"});if(!r.ok)throw Error();const data=await r.json();setItems(data.instruments);setScenarios(data.scenarios);setPortfolios(data.leaderboard);if(data.settings){setCash(data.settings.initialCash);setFee(data.settings.feeBps);}},[]);
 useEffect(()=>{const timer=setTimeout(()=>void refresh().catch(()=>setError(true)),0);return()=>clearTimeout(timer);},[refresh]);
 async function send(body:object){setError(false);setSaved(false);setBusy(true);try{const r=await fetch("/api/admin/market",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(!r.ok)throw Error();await refresh();setSaved(true);return true;}catch{setError(true);return false;}finally{setBusy(false);}}
 async function save(event:FormEvent){event.preventDefault();if(edit&&await send({action:"instrument",...edit}))setEdit(null);}
 return <div className="space-y-5"><PageHeading title={tr("title")}/><p className="info-note">{tr("disclaimer")}</p>{error&&<p role="alert" className="form-error">{tr("error")}</p>}{saved&&<p role="status">{tr("saved")}</p>}
 <section className="panel space-y-4"><h2>{tr("settings")}</h2><form className="form-stack" onSubmit={e=>{e.preventDefault();void send({action:"settings",initialCash,feeBps});}}><label>{tr("capital")}<input inputMode="numeric" pattern="[0-9]{1,12}" required value={initialCash} onChange={e=>setCash(e.target.value)}/></label><label>{tr("fee")}<input type="number" min={0} max={1000} required value={feeBps} onChange={e=>setFee(e.target.valueAsNumber)}/></label><button className="button button-primary" disabled={busy}>{t("save")}</button></form></section>
 <section className="panel space-y-3"><div className="flex justify-between gap-2"><h2>{tr("list")}</h2><button type="button" className="button button-primary" onClick={()=>{setOriginal(false);setEdit(fresh());}}>{tr("add")}</button></div>{items===null&&!error&&<p role="status">{t("loading")}</p>}{items?.map(item=><div key={item.symbol} className="flex justify-between border-b py-2"><span>{item.symbol} · {item.name}</span><button type="button" className="text-link" onClick={()=>{setOriginal(true);setEdit(item);}}>{tr("edit")}</button></div>)}</section>
 <section className="panel space-y-3"><h2>{tr("leaderboard")}</h2>{portfolios.map((p,index)=><details key={p.userId}><summary>{index+1}. {p.name} {p.isDemo&&"· "+tr("demo")} · {tr("profit")} {p.profit} тиын</summary><p>{tr("cash")} {p.cash} тиын</p>{p.positions.map(x=><p key={x.symbol}>{x.symbol} · {x.quantity}</p>)}</details>)}</section>
 <section className="panel space-y-3"><button type="button" className="button button-outline" onClick={()=>setScenario(true)}>{tr("scenario")}</button>{scenarios.map(item=><p key={item.id}>{item.name} · {item.startsAt.slice(0,10)} — {item.endsAt.slice(0,10)}</p>)}</section>
 {edit&&<Modal open title={tr(original?"edit":"add")} onClose={()=>{if(!busy)setEdit(null);}}><form className="form-stack" onSubmit={save}>
 <label>Ticker<input required pattern="[A-Z0-9]{2,10}" disabled={original} value={edit.symbol} onChange={e=>setEdit({...edit,symbol:e.target.value.toUpperCase()})}/></label>
 <label>{tr("name")}<input required maxLength={80} value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/></label><label>{tr("sector")}<input required maxLength={80} value={edit.sector} onChange={e=>setEdit({...edit,sector:e.target.value})}/></label>
 <label>{tr("kind")}<select value={edit.kind} onChange={e=>setEdit({...edit,kind:e.target.value as Item["kind"]})}><option>STOCK</option><option>BOND</option></select></label>
 {([["basePrice","price",1,9999999999],["seed","seed",0,1000000],["driftBps","drift",-100,100],["swingBps","swing",0,5000],["couponBps","coupon",0,5000],["yieldBps","yield",0,5000],["maturityMonth","maturity",0,12000]] as const).map(([field,label,min,max])=><label key={field}>{tr(label)}<input type="number" min={min} max={max} required value={edit[field]} onChange={e=>setEdit({...edit,[field]:field==="basePrice"?e.target.value:e.target.valueAsNumber})}/></label>)}
 <label>{tr("enabled")}<select value={String(edit.enabled)} onChange={e=>setEdit({...edit,enabled:e.target.value==="true"})}><option value="true">{tr("yes")}</option><option value="false">{tr("no")}</option></select></label><button className="button button-primary" disabled={busy}>{t("save")}</button></form></Modal>}
 {scenario&&<Modal open title={tr("scenario")} onClose={()=>{if(!busy)setScenario(false);}}><form className="form-stack" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const body={action:"scenario",name:String(f.get("name")),startsAt:new Date(String(f.get("start"))).toISOString(),endsAt:new Date(String(f.get("end"))).toISOString(),stockBps:Number(f.get("stock")),yieldBps:Number(f.get("yield"))};if(await send(body))setScenario(false);}}>
 <label>{tr("name")}<input required name="name" maxLength={80}/></label><label>{tr("start")}<input required type="datetime-local" name="start"/></label><label>{tr("end")}<input required type="datetime-local" name="end"/></label><label>{tr("stockMove")}<input required name="stock" type="number" min={-9000} max={10000} defaultValue={0}/></label><label>{tr("yieldMove")}<input required name="yield" type="number" min={-10000} max={10000} defaultValue={0}/></label><button className="button button-primary" disabled={busy}>{t("save")}</button></form></Modal>}
 </div>;
}
