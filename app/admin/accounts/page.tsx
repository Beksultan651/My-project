"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Modal, PageHeading } from "@/components/ui";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";

const statuses = {ACTIVE:"adminStatusActive",PENDING:"adminStatusPending",REJECTED:"adminStatusRejected",BLOCKED:"adminStatusBlocked",ARCHIVED:"adminStatusArchived"} as const;
type Status = keyof typeof statuses;
type Assignment = { id:string; body:string; completed:boolean; dueAt:string|null; admin:{username:string} };
type Account = { id:string; username:string; fullName:string|null; email:string|null; status:Status; isAdmin:boolean; isDemo:boolean; lastSeenAt:string|null; createdAt:string|null; _count?:{sessions:number}; supervised?:boolean;
  author?:string; progress?: { lessonId:string; score:number; completedAt:string; lesson:{title:Record<"kk"|"ru"|"en",string>; module:{track:{title:Record<"kk"|"ru"|"en",string>}}} }[]; assignments?:Assignment[] };
type Activity = { id:string; action:string; createdAt:string };
type Overview = {students:number; weekly:number; openAssignments:number; completionAvg:number; counts:{status:Status;_count:number}[]; sessions:number; complaints:number; lessons:number; grants:number; unread:number; registrations:{month:string;count:number}[]; activities:Activity[]; sampleActivities:Activity[];
  leaderboard:{id:string;fullName:string|null;username:string;_count:{progress:number}}[]};
const actions: Record<Status, Status[]> = {ACTIVE:["BLOCKED","ARCHIVED"],PENDING:["ACTIVE","REJECTED","ARCHIVED"],REJECTED:["PENDING","ARCHIVED"],BLOCKED:["ACTIVE","ARCHIVED"],ARCHIVED:["BLOCKED"]};
const actionLabels = {ACTIVE:"adminActivateAction",PENDING:"adminReconsiderAction",REJECTED:"adminRejectAction",BLOCKED:"adminBlockAction",ARCHIVED:"adminArchiveAction"} as const;
const sections = ["Шолу","Пайдаланушылар","Тіркелу өтінімдері","Аудит"] as const;
type Section = typeof sections[number];
const sectionNames: Record<Section, MessageKey> = {"Шолу":"adminOverviewTab","Пайдаланушылар":"adminUsersTab","Тіркелу өтінімдері":"adminRequestsTab","Аудит":"adminAuditTab"};

export default function AdminAccounts() {
  const { t, locale, date } = useI18n();
  const [task,setTask]=useState<{id?:string;body:string;completed:boolean}|null>(null);
  const [taskFilter,setTaskFilter]=useState("all");
  const [section,setSection]=useState<Section>("Шолу");
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [overview,setOverview]=useState<Overview|null>(null);
  const [detail,setDetail]=useState<Account|null>(null);
  const [resultLimit,setResultLimit]=useState(10);
  const [name,setName]=useState("");
  const [filters,setFilters]=useState({q:"",status:"",role:"",from:"",to:"",sort:"",demo:"",letter:""});
  const [page,setPage]=useState(1), [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true), [busy,setBusy]=useState(false);
  const [error,setError]=useState(""), [notice,setNotice]=useState("");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") !== "users") return;
    const timer = window.setTimeout(() => setSection("Пайдаланушылар"), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    const params=new URLSearchParams({...filters,page:String(page)});
    if(section==="Шолу"||section==="Аудит")params.set("view","overview");
    if(section==="Тіркелу өтінімдері")params.set("status","PENDING");
    try{
      const response=await fetch("/api/admin/accounts?"+params,{signal,cache:"no-store"});
      if(!response.ok)throw new Error(response.status===403?t("academyForbidden"):t("adminLoadUsersError"));
      const result=await response.json();
      if(signal?.aborted)return;
      if(params.get("view")==="overview")setOverview(result);
      else {setAccounts(result.items);setTotal(result.total);}
      setError("");
    }catch(cause){if(!signal?.aborted)setError((cause as Error).message);}
    finally{if(!signal?.aborted)setLoading(false);}
  },[filters,page,section,t]);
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
      const {item}=await response.json();setDetail(item);setName(item.fullName??"");setResultLimit(10);
    }catch{setError(t("adminDetailError"));}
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
      if(!response.ok)throw Error(response.status===409?t("adminStatusChanged"):t("adminFailed"));
      setNotice(t("adminSaved"));await refresh();
      if(detail && method!=="DELETE")await inspect(detail.id);
      if(method==="DELETE")setDetail(null);
    }catch(cause){setError((cause as Error).message);}
    finally{setBusy(false);}
  }

  return <div className="space-y-5">
    <PageHeading title={t("adminPanel")}/>
    <div className="flex flex-wrap gap-2">
      {sections.map(item=><button key={item} className={item===section?"button button-primary":"button button-outline"} aria-pressed={item===section}
        onClick={()=>{if(item!==section){setSection(item);setPage(1);setDetail(null);setFilters({q:"",status:"",role:"",from:"",to:"",sort:"",demo:"",letter:""});setLoading(true);}}}>{t(sectionNames[item])}</button>)}
      <Link className="button button-outline" href="/admin/academy">{t("academyAdmin")}</Link>
      <Link className="button button-outline" href="/supervision">{t("adminFinanceMessages")}</Link>
      <Link className="button button-outline" href="/profile">{t("adminComplaintsExit")}</Link>
    </div>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {loading?<p role="status">{t("loading")}</p>:<>
      {section==="Шолу"&&overview&&<>
        <div className="learning-stats">
          <div className="panel">{t("adminStudents")}<strong>{overview.students}</strong></div>
          <div className="panel">{t("adminWeekly")}<strong>{overview.weekly}</strong></div>
          <div className="panel">{t("adminCompletion")}<strong>{overview.completionAvg}%</strong></div>
          <div className="panel">{t("adminOpenTasks")}<strong>{overview.openAssignments}</strong></div>
        </div>
        <section className="panel grid gap-4 sm:grid-cols-2">
        <p>{t("adminAllAccounts")} · {overview.counts.reduce((total,row)=>total+row._count,0)}</p>
        {Object.entries(statuses).map(([status,label])=><p key={status}>{t(label as MessageKey)} · {overview.counts.find(row=>row.status===status)?._count??0}</p>)}
        <p>{t("adminActiveSessions")} · {overview.sessions}</p><p>{t("adminOpenComplaints")} · {overview.complaints}</p>
        <p>{t("adminCompletedLessons")} · {overview.lessons}</p><p>{t("adminUnread")} · {overview.unread}</p><p>{t("adminGrants")} · {overview.grants}</p>
        <div><h2>{t("adminRegistrationTrend")}</h2>{overview.registrations.length ?
          overview.registrations.map(item=><p key={item.month}>{item.month} · {item.count}</p>) : <p>{t("adminNoRegistrationDates")}</p>}</div>
      </section>
      {!!overview.leaderboard?.length && <section className="panel space-y-2" aria-label={t("sampleLeaderboard")}>
        <h2>{t("sampleLeaderboard")} <small>· {t("sampleData")}</small></h2>
        <ol className="list-decimal pl-5">{overview.leaderboard.map(person=><li key={person.id}>{person.fullName??person.username} · {person._count.progress}</li>)}</ol>
      </section>}</>}
      {section==="Аудит"&&overview&&<section className="panel space-y-2">
        <h2>{t("adminMyActivity")}</h2>{!overview.activities.length&&<p>{t("adminNoActivity")}</p>}
        {overview.activities.map(item=><p key={item.id}>{new Date(item.createdAt).toLocaleString(locale==="kk"?"kk-KZ":locale==="ru"?"ru-RU":"en-US")} · {item.action}</p>)}
        {!!overview.sampleActivities?.length&&<section aria-label={t("sampleAudit")} className="space-y-2">
          <h3>{t("sampleAudit")} <small>· {t("sampleData")}</small></h3>
          <ul>{overview.sampleActivities.map(item=><li key={item.id}>{date(item.createdAt.slice(0,10))} · {item.action}</li>)}</ul>
        </section>}
      </section>}
      {(section==="Пайдаланушылар"||section==="Тіркелу өтінімдері")&&<section className="panel space-y-4">
        <div className="form-stack grid gap-3 sm:grid-cols-2">
          <label>{t("adminSearchPeople")}<input value={filters.q} onChange={event=>filter("q",event.target.value)}/></label>
          {section==="Пайдаланушылар"&&<label>{t("adminTaskFilter")}<select value={filters.status} onChange={event=>filter("status",event.target.value)}><option value="">{t("adminAll")}</option>{Object.entries(statuses).map(([key,label])=><option value={key} key={key}>{t(label as MessageKey)}</option>)}</select></label>}
          <label>{t("adminRole")}<select value={filters.role} onChange={event=>filter("role",event.target.value)}><option value="">{t("adminAll")}</option><option value="admin">{t("adminRoleAdmin")}</option><option value="user">{t("adminRoleUser")}</option></select></label>
          <label>{t("adminSort")}<select value={filters.sort} onChange={event=>filter("sort",event.target.value)}><option value="">{t("adminNewest")}</option><option value="name">{t("adminSortAscending")}</option><option value="name-desc">{t("adminSortDescending")}</option><option value="activity">{t("adminActivity")}</option><option value="progress">{t("adminProgressSort")}</option></select></label>
          <label>{t("adminDemo")}<select value={filters.demo} onChange={event=>filter("demo",event.target.value)}><option value="">{t("adminAll")}</option><option value="only">{t("adminOnlyDemo")}</option><option value="hide">{t("adminReal")}</option></select></label>
          <label>{t("adminLetter")}<input maxLength={1} value={filters.letter} onChange={event=>filter("letter",event.target.value)}/></label>
          <label>{t("adminFromDate")}<input type="date" value={filters.from} onChange={event=>filter("from",event.target.value)}/></label>
          <label>{t("adminToDate")}<input type="date" value={filters.to} onChange={event=>filter("to",event.target.value)}/></label>
        </div>
        <button type="button" className="button button-outline" onClick={()=>{setPage(1);setFilters({q:"",status:"",role:"",from:"",to:"",sort:"",demo:"",letter:""});}}>{t("adminReset")}</button>
        <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>{t("adminName")}</th><th>Email</th><th>{t("adminTaskFilter")}</th><th>{t("adminRole")}</th><th>{t("adminRegistered")}</th></tr></thead>
          <tbody>{accounts.map(item=><tr key={item.id} className="border-t"><td><button className="text-link py-2" onClick={()=>void inspect(item.id)}>{item.fullName||item.username}</button>{item.isDemo && <small> · DEMO</small>}</td><td>{item.email??"—"}</td><td>{t(statuses[item.status])}</td><td>{t(item.isAdmin?"adminRoleAdmin":"adminRoleUser")}</td><td>{item.createdAt?.slice(0,10)??t("registrationDateMissing")}</td></tr>)}</tbody></table></div>
        {!accounts.length&&<p>{t("adminNoMatches")}</p>}
        <div className="flex gap-3 items-center">
          <button className="button button-outline" disabled={page===1} onClick={()=>{setLoading(true);setPage(page-1);}}>{t("adminPrevious")}</button>
          <span>{page} / {Math.max(1,Math.ceil(total/20))}</span>
          <button className="button button-outline" disabled={page*20>=total} onClick={()=>{setLoading(true);setPage(page+1);}}>{t("adminNext")}</button>
        </div>
        {detail&&<Modal open wide title={detail.fullName || detail.username} onClose={()=>{if(!busy)setDetail(null);}}><div className="space-y-4">{error&&<p role="alert" className="form-error">{error}</p>}<div className="learning-profile"><section className="space-y-3"><h3>@{detail.username} {detail.isDemo && " · DEMO"}</h3>
          <p>ID · {detail.id}</p><p>{detail.email??"—"} · {t(statuses[detail.status])}</p><p>{t("adminActivity")} · {detail.lastSeenAt?.slice(0,10)??"—"}</p><p>{t("adminRegistered")} · {detail.createdAt?.slice(0,10)??t("registrationDateMissing")}</p>
          {!detail.isAdmin&&<>
            <form className="form-stack" onSubmit={event=>{event.preventDefault();void change("PATCH",{action:"metadata",id:detail.id,fullName:name});}}>
              <label>{t("adminFullName")}<input value={name} maxLength={100} onChange={event=>setName(event.target.value)}/></label><button className="button button-outline" disabled={busy}>{t("save")}</button>
            </form>
            <div className="flex flex-wrap gap-2">{actions[detail.status].map(status=><button key={status} className="button button-outline" disabled={busy} onClick={()=>{
              if(confirm(detail.username+" · "+t(actionLabels[status])+"?"))void change("PATCH",{id:detail.id,status});
            }}>{t(actionLabels[status])}</button>)}</div>
          </>}
          {detail.isDemo&&<button type="button" className="button button-outline" disabled={busy}
            onClick={()=>{if(confirm(t("adminDeleteConfirm")))void change("DELETE",{id:detail.id});}}>{t("adminDeleteDemo")}</button>}
          </section><section className="space-y-3">
            <h3>{t("adminProgress")}</h3>
            {!detail.supervised ? <p>{t("adminConsentRequired")}</p> : <>
              {!detail.progress?.length && <p>{t("adminNoProgress")}</p>}
              {detail.progress && detail.progress.length > 0 && <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <caption className="sr-only">{t("academyResults")}</caption>
                    <thead><tr><th scope="col">{t("learn")}</th><th scope="col">{t("academyResultScore")}</th><th scope="col">{t("academyCompletedAt")}</th></tr></thead>
                    <tbody>{detail.progress.slice(0,resultLimit).map(item=><tr key={item.lessonId} className="border-t">
                      <td className="py-2 pr-3"><strong>{item.lesson.title[locale]}</strong><br/><small>{item.lesson.module.track.title[locale]}</small></td>
                      <td className="pr-3">{item.score}%</td>
                      <td><time dateTime={item.completedAt}>{date(item.completedAt.slice(0,10))}</time></td>
                    </tr>)}</tbody>
                  </table>
                </div>
                {detail.progress.length>resultLimit&&<button type="button" className="button button-outline" onClick={()=>setResultLimit(limit=>limit+10)}>{t("academyShowMore")}</button>}
              </>}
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
