"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Modal, PageHeading } from "@/components/ui";
import { useI18n } from "@/components/i18n-provider";

const statuses = {ACTIVE:"Белсенді",PENDING:"Күтуде",REJECTED:"Қабылданбаған",BLOCKED:"Бұғатталған",ARCHIVED:"Мұрағатта"};
type Status = keyof typeof statuses;
type Assignment = { id:string; body:string; completed:boolean; dueAt:string|null; admin:{username:string} };
type Account = { id:string; username:string; fullName:string|null; email:string|null; status:Status; isAdmin:boolean; isDemo:boolean; lastSeenAt:string|null; createdAt:string|null; _count?:{sessions:number}; supervised?:boolean;
  author?:string; progress?: { score:number; completedAt:string; lesson:{title:Record<"kk"|"ru"|"en",string>; module:{track:{title:Record<"kk"|"ru"|"en",string>}}} }[]; assignments?:Assignment[] };
type Overview = {students:number; weekly:number; openAssignments:number; completionAvg:number; counts:{status:Status;_count:number}[]; sessions:number; complaints:number; lessons:number; grants:number; unread:number; registrations:{month:string;count:number}[]; activities:{id:string;action:string;createdAt:string}[]};
const actions: Record<Status, Status[]> = {ACTIVE:["BLOCKED","ARCHIVED"],PENDING:["ACTIVE","REJECTED","ARCHIVED"],REJECTED:["PENDING","ARCHIVED"],BLOCKED:["ACTIVE","ARCHIVED"],ARCHIVED:["BLOCKED"]};
const actionLabels = {ACTIVE:"Белсендіру",PENDING:"Қайта қарауға жіберу",REJECTED:"Қабылдамау",BLOCKED:"Бұғаттау",ARCHIVED:"Мұрағаттау"};
const sections = ["Шолу","Пайдаланушылар","Тіркелу өтінімдері","Аудит"] as const;
type Section = typeof sections[number];

export default function AdminAccounts() {
  const { t, locale } = useI18n();
  const [task,setTask]=useState<{id?:string;body:string;completed:boolean}|null>(null);
  const [taskFilter,setTaskFilter]=useState("all");
  const [section,setSection]=useState<Section>("Шолу");
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [overview,setOverview]=useState<Overview|null>(null);
  const [detail,setDetail]=useState<Account|null>(null);
  const [name,setName]=useState("");
  const [filters,setFilters]=useState({q:"",status:"",role:"",from:"",to:"",sort:"",demo:"",letter:""});
  const [page,setPage]=useState(1), [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true), [busy,setBusy]=useState(false);
  const [error,setError]=useState(""), [notice,setNotice]=useState("");
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    const params=new URLSearchParams({...filters,page:String(page)});
    if(section==="Шолу"||section==="Аудит")params.set("view","overview");
    if(section==="Тіркелу өтінімдері")params.set("status","PENDING");
    try{
      const response=await fetch("/api/admin/accounts?"+params,{signal,cache:"no-store"});
      if(!response.ok)throw new Error(response.status===403?"Әкімші рұқсаты қажет.":"Деректерді жүктеу мүмкін болмады.");
      const result=await response.json();
      if(signal?.aborted)return;
      if(params.get("view")==="overview")setOverview(result);
      else {setAccounts(result.items);setTotal(result.total);}
      setError("");
    }catch(cause){if(!signal?.aborted)setError((cause as Error).message);}
    finally{if(!signal?.aborted)setLoading(false);}
  },[filters,page,section]);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>void refresh(controller.signal),200);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[refresh]);
  function filter(key:keyof typeof filters,value:string){
    setLoading(true);setPage(1);setFilters(prev=>({...prev,[key]:value}));
  }
  async function inspect(id:string){
    try{
      const response=await fetch("/api/admin/accounts?id="+encodeURIComponent(id),{cache:"no-store"});
      if(!response.ok)throw Error();
      const {item}=await response.json();setDetail(item);setName(item.fullName??"");
    }catch{setError("Пайдаланушы туралы деректі ашу мүмкін болмады.");}
  }
  async function saveTask(action:"save"|"delete", value: {id?:string;body:string;completed:boolean}) {
    if (!detail) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/learning-tasks", {
        method: action==="delete" ? "DELETE" : value.id ? "PATCH" : "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify(action==="delete" ? {id:value.id} : { ...value, assigneeId:detail.id }),
      });
      if (!response.ok) throw Error();
      setTask(null);
      await inspect(detail.id);
      setNotice(t("adminSaved"));
    } catch { setError(t("adminFailed")); }
    finally { setBusy(false); }
  }
  async function change(method:"POST"|"PATCH"|"DELETE",body:object){
    setBusy(true);setNotice("");setError("");
    try{
      const response=await fetch("/api/admin/accounts",{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!response.ok)throw Error(response.status===409?"Мәртебе өзгеріп кеткен. Тізімді жаңартыңыз.":"Әрекет орындалмады.");
      setNotice("Өзгеріс сақталды.");await refresh();
      if(detail && method!=="DELETE")await inspect(detail.id);
      if(method==="DELETE")setDetail(null);
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  }

  return <div className="space-y-5">
    <PageHeading title="Әкімші панелі"/>
    <div className="flex flex-wrap gap-2">
      {sections.map(item=><button key={item} className={item===section?"button button-primary":"button button-outline"} aria-pressed={item===section}
        onClick={()=>{if(item!==section){setSection(item);setPage(1);setDetail(null);setFilters({q:"",status:"",role:"",from:"",to:"",sort:"",demo:"",letter:""});setLoading(true);}}}>{item}</button>)}
      <Link className="button button-outline" href="/admin/academy">{t("academyAdmin")}</Link>
      <Link className="button button-outline" href="/supervision">Қаржы және хабарламалар</Link>
      <Link className="button button-outline" href="/profile">Шағымдар және шығу</Link>
    </div>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {loading?<p role="status">Жүктелуде…</p>:<>
      {section==="Шолу"&&overview&&<>
        <div className="learning-stats">
          <div className="panel">{t("adminStudents")}<strong>{overview.students}</strong></div>
          <div className="panel">{t("adminWeekly")}<strong>{overview.weekly}</strong></div>
          <div className="panel">{t("adminCompletion")}<strong>{overview.completionAvg}%</strong></div>
          <div className="panel">{t("adminOpenTasks")}<strong>{overview.openAssignments}</strong></div>
        </div>
        <section className="panel grid gap-4 sm:grid-cols-2">
        <p>Барлық аккаунт · {overview.counts.reduce((total,row)=>total+row._count,0)}</p>
        {Object.entries(statuses).map(([status,label])=><p key={status}>{label} · {overview.counts.find(row=>row.status===status)?._count??0}</p>)}
        <p>Белсенді сессиясы бар · {overview.sessions}</p><p>Ашық шағым · {overview.complaints}</p>
        <p>Сабақ аяқтаған · {overview.lessons}</p><p>Оқылмаған хабарлама · {overview.unread}</p><p>Рұқсат аясындағы қаражат бөлу · {overview.grants}</p>
        <div><h2>Соңғы алты айда тіркелгендер</h2>{overview.registrations.length ?
          overview.registrations.map(item=><p key={item.month}>{item.month} · {item.count}</p>) : <p>Тіркелу күні бар жазба жоқ.</p>}</div>
      </section></>}
      {section==="Аудит"&&overview&&<section className="panel space-y-2">
        <h2>Өзімнің соңғы әрекеттерім</h2>{!overview.activities.length&&<p>Журнал бос.</p>}
        {overview.activities.map(item=><p key={item.id}>{new Date(item.createdAt).toLocaleString("kk-KZ")} · {item.action}</p>)}
      </section>}
      {(section==="Пайдаланушылар"||section==="Тіркелу өтінімдері")&&<section className="panel space-y-4">
        <div className="form-stack grid gap-3 sm:grid-cols-2">
          <label>Аты немесе email<input value={filters.q} onChange={event=>filter("q",event.target.value)}/></label>
          {section==="Пайдаланушылар"&&<label>Мәртебе<select value={filters.status} onChange={event=>filter("status",event.target.value)}><option value="">Барлығы</option>{Object.entries(statuses).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>}
          <label>Рөл<select value={filters.role} onChange={event=>filter("role",event.target.value)}><option value="">Барлығы</option><option value="admin">Әкімші</option><option value="user">Пайдаланушы</option></select></label>
          <label>Сұрыптау<select value={filters.sort} onChange={event=>filter("sort",event.target.value)}><option value="">Жаңа тіркелгендер</option><option value="name">А–Я</option><option value="name-desc">Я–А</option><option value="activity">{t("adminActivity")}</option><option value="progress">{t("adminProgressSort")}</option></select></label>
          <label>{t("adminDemo")}<select value={filters.demo} onChange={event=>filter("demo",event.target.value)}><option value="">{t("adminAll")}</option><option value="only">{t("adminOnlyDemo")}</option><option value="hide">{t("adminReal")}</option></select></label>
          <label>{t("adminLetter")}<input maxLength={1} value={filters.letter} onChange={event=>filter("letter",event.target.value)}/></label>
          <label>Тіркелген күні, бастап<input type="date" value={filters.from} onChange={event=>filter("from",event.target.value)}/></label>
          <label>Тіркелген күні, дейін<input type="date" value={filters.to} onChange={event=>filter("to",event.target.value)}/></label>
        </div>
        <button type="button" className="button button-outline" onClick={()=>{setPage(1);setFilters({q:"",status:"",role:"",from:"",to:"",sort:"",demo:"",letter:""});}}>{t("adminReset")}</button>
        <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Аты</th><th>Email</th><th>Мәртебе</th><th>Рөл</th><th>Тіркелген күні</th></tr></thead>
          <tbody>{accounts.map(item=><tr key={item.id} className="border-t"><td><button className="text-link py-2" onClick={()=>void inspect(item.id)}>{item.fullName||item.username}</button>{item.isDemo && <small> · DEMO</small>}</td><td>{item.email??"—"}</td><td>{statuses[item.status]}</td><td>{item.isAdmin?"Әкімші":"Пайдаланушы"}</td><td>{item.createdAt?.slice(0,10)??"—"}</td></tr>)}</tbody></table></div>
        {!accounts.length&&<p>Сүзгіге сай аккаунт жоқ.</p>}
        <div className="flex gap-3 items-center">
          <button className="button button-outline" disabled={page===1} onClick={()=>{setLoading(true);setPage(page-1);}}>Алдыңғы</button>
          <span>{page} / {Math.max(1,Math.ceil(total/20))}</span>
          <button className="button button-outline" disabled={page*20>=total} onClick={()=>{setLoading(true);setPage(page+1);}}>Келесі</button>
        </div>
        {detail&&<Modal open wide title={detail.fullName || detail.username} onClose={()=>{if(!busy)setDetail(null);}}><div className="space-y-4">{error&&<p role="alert" className="form-error">{error}</p>}<div className="learning-profile"><section className="space-y-3"><h3>@{detail.username} {detail.isDemo && " · DEMO"}</h3>
          <p>ID · {detail.id}</p><p>{detail.email??"—"} · {statuses[detail.status]}</p><p>{t("adminActivity")} · {detail.lastSeenAt?.slice(0,10)??"—"}</p><p>{t("adminRegistered")} · {detail.createdAt?.slice(0,10)??"—"}</p>
          {!detail.isAdmin&&<>
            <form className="form-stack" onSubmit={event=>{event.preventDefault();void change("PATCH",{action:"metadata",id:detail.id,fullName:name});}}>
              <label>Аты-жөні<input value={name} maxLength={100} onChange={event=>setName(event.target.value)}/></label><button className="button button-outline" disabled={busy}>Сақтау</button>
            </form>
            <div className="flex flex-wrap gap-2">{actions[detail.status].map(status=><button key={status} className="button button-outline" disabled={busy} onClick={()=>{
              if(confirm(detail.username+" · "+actionLabels[status]+"?"))void change("PATCH",{id:detail.id,status});
            }}>{actionLabels[status]}</button>)}</div>
          </>}
          {detail.isDemo&&<button type="button" className="button button-outline" disabled={busy}
            onClick={()=>{if(confirm(t("adminDeleteConfirm")))void change("DELETE",{id:detail.id});}}>{t("adminDeleteDemo")}</button>}
          </section><section className="space-y-3">
            <h3>{t("adminProgress")}</h3>
            {!detail.supervised ? <p>{t("adminConsentRequired")}</p> : <>
              {!detail.progress?.length && <p>{t("adminNoProgress")}</p>}
              {detail.progress?.slice(0,10).map((item,index)=><p key={index}>{item.lesson.module.track.title[locale]} · {item.lesson.title[locale]} · {item.score}%</p>)}
              <div className="flex flex-wrap justify-between gap-2">
                <h3>{t("adminAssignments")}</h3>
                <button type="button" className="button button-primary" onClick={()=>{setError("");setTask({body:"",completed:false});}}>{t("adminAddTask")}</button>
              </div>
              <label>{t("adminTaskFilter")} <select value={taskFilter} onChange={event=>setTaskFilter(event.target.value)}>
                <option value="all">{t("adminAll")}</option><option value="done">{t("adminDone")}</option><option value="todo">{t("adminTodo")}</option>
              </select></label>
              {detail.assignments?.filter(item=>taskFilter==="all"||item.completed===(taskFilter==="done")).map(item=><div key={item.id} className="learning-task-row">
                <span>{item.body} · {t(item.completed?"adminDone":"adminTodo")}</span><div className="learning-tools">
                  <button type="button" className="button button-outline" onClick={()=>{setError("");setTask({id:item.id,body:item.body,completed:item.completed});}}>{t("academyEdit")}</button>
                  <button type="button" className="button learning-delete" disabled={busy} onClick={()=>{if(confirm(t("adminDeleteConfirm")))void saveTask("delete",item);}}>{t("adminDelete")}</button>
                </div>
              </div>)}
            </>}
          </section></div>
        </div></Modal>}
        {task&&detail&&<Modal open title={t(task.id?"adminEditTask":"adminAddTask")} onClose={()=>{if(!busy)setTask(null);}}>
          <form className="form-stack" onSubmit={event=>{event.preventDefault();void saveTask("save",task);}}>
            <label>{t("adminTaskText")}<textarea required maxLength={1000} rows={4} value={task.body} onChange={event=>setTask({...task,body:event.target.value})}/></label>
            <label>{t("adminAuthor")}<input readOnly value={detail.author??""}/></label>
            <label>{t("adminTaskFilter")}<select value={String(task.completed)} onChange={event=>setTask({...task,completed:event.target.value==="true"})}>
              <option value="false">{t("adminTodo")}</option><option value="true">{t("adminDone")}</option>
            </select></label>
            {error&&<p role="alert" className="form-error">{error}</p>}
            <div className="modal-actions"><button type="submit" className="button button-primary" disabled={busy||!task.body.trim()}>{t("save")}</button><button type="button" className="button button-outline" onClick={()=>setTask(null)}>{t("cancel")}</button></div>
          </form>
        </Modal>}
      </section>}
    </>}
  </div>;
}
