import { randomBytes, randomUUID } from "node:crypto";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getToken, json, readJson, sameOrigin } from "@/lib/finance-http";
import { getPrisma } from "@/lib/prisma";
import { invitationDigest } from "@/lib/invitations";
import { AccountStatus, type Prisma } from "@/lib/generated/prisma/client";

const select = { id: true, username: true, fullName: true, email: true, status: true,
  createdAt: true, isAdmin: true, isDemo: true, lastSeenAt: true } as const;
const transitions: Record<AccountStatus, AccountStatus[]> = {
  PENDING: ["ACTIVE","REJECTED","ARCHIVED"], ACTIVE:["BLOCKED","ARCHIVED"],
  REJECTED:["PENDING","ARCHIVED"], BLOCKED:["ACTIVE","ARCHIVED"], ARCHIVED:["BLOCKED"],
};
const db = getPrisma;

async function handle(request: Request) {
  if ((request.method !== "GET" || request.headers.has("origin")) && !sameOrigin(request)) return json({},403);
  const viewer = await getFinanceAccountDb().session(getToken(request));
  if (!viewer) return json({},401);
  if (!await db().user.count({ where:{ id:viewer.id,role:"ADMIN",status:"ACTIVE" } })) return json({},403);
  const actor = viewer.id;
  const params = new URL(request.url).searchParams;
  if (request.method === "GET") {
    const view = params.get("view");
    if (view === "overview") {
      const [counts, sessions, complaints, activities, lessons, grants, unread, registrations] = await Promise.all([
        db().user.groupBy({by:["status"],_count:true}), db().session.findMany({where:{expires:{gt:BigInt(Date.now())},user:{status:"ACTIVE"}},distinct:["userId"],select:{userId:true}}),
        db().complaint.count({where:{reviewed:false}}), db().adminEvent.findMany({where:{actor},orderBy:{createdAt:"desc"},take:30,select:{id:true,action:true,createdAt:true}}),
        db().user.count({where:{progress:{some:{}}}}), db().virtualGrant.count({where:{adminId:actor,link:{active:true}}}),
        db().coachMessage.count({where:{adminId:actor,fromAdmin:false,readAt:null,link:{active:true}}}),
        db().$queryRaw<{month:string;count:number}[]>`
          SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Almaty','YYYY-MM') AS month, COUNT(*)::int AS count
          FROM users WHERE "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Almaty' >=
            date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Almaty') - interval '5 months'
          GROUP BY 1 ORDER BY 1`,
      ]);
      const [students, weekly, openAssignments, publishedLessons, completions, leaderboard, sampleActivities] = await Promise.all([
        db().user.count({ where: { role: "STUDENT" } }),
        db().user.count({ where: { role: "STUDENT", lastSeenAt: { gte: new Date(Date.now() - 7 * 86400000) } } }),
        db().learningTask.count({ where: { adminId: actor, completed: false, OR: [
          { assigneeId: null }, { assignee: { isDemo: true } },
          { assignee: { studentLinks: { some: { adminId: actor, active: true } } } },
        ] } }),
        db().lesson.count({ where: { published: true, module: { track: { published: true } } } }),
        db().lessonProgress.count({ where: {
          learner: { role: "STUDENT" }, lesson: { published: true, module: { track: { published: true } } },
        } }),
        db().user.findMany({ where: { isDemo: true, role: "STUDENT" },
          orderBy: [{ progress: { _count: "desc" } }, { username: "asc" }], take: 10,
          select: { id: true, fullName: true, username: true, _count: { select: { progress: true } } },
        }),
        db().adminEvent.findMany({ where: { isSample: true }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 10,
          select: { id: true, action: true, createdAt: true },
        }),
      ]);
      const completionAvg = students && publishedLessons ? Math.round(completions * 100 / (students * publishedLessons)) : 0;
      return json({counts,sessions:sessions.length,complaints,activities,lessons,grants,unread,registrations,students,weekly,openAssignments,completionAvg,leaderboard,sampleActivities});
    }
    if (view === "invitations") return json({items:await db().invitation.findMany({where:{creatorId:actor},orderBy:{createdAt:"desc"},take:100,
      select:{id:true,createdAt:true,expiresAt:true,usedAt:true,revokedAt:true}}).then(items=>items.map(item=>({...item,expired:item.expiresAt.getTime()<=Date.now()})))});
    const id = params.get("id");
    if(id) {
      const item = await db().user.findUnique({where:{id},select:{...select,_count:{select:{sessions:{where:{expires:{gt:BigInt(Date.now())}}}}}}});
      if (!item) return json({},404);
      const supervised = item.isDemo || !!await db().supervision.count({ where: { adminId: actor, studentId: id, active: true } });
      const progress = supervised ? await db().lessonProgress.findMany({
        where: { userId: id, learner: { OR: [{ isDemo: true }, { studentLinks: { some: { adminId: actor, active: true } } }] } },
        take: 1000, orderBy: [{ completedAt: "desc" }, { lessonId: "asc" }],
        select: { lessonId: true, score: true, completedAt: true, lesson: { select: { title: true, module: { select: { track: { select: { title: true } } } } } } },
      }) : [];
      const assignments = supervised ? await db().learningTask.findMany({
        where: { assigneeId: id, adminId: actor }, take: 100, orderBy: { createdAt: "desc" },
        select: { id: true, body: true, completed: true, dueAt: true, admin: { select: { username: true } } },
      }) : [];
      return json({ item: { ...item, supervised, progress, assignments, author: viewer.username } });
    }
    const query = (params.get("q")??"").trim().slice(0,100), status = params.get("status") as AccountStatus;
    const page = Math.min(10000, Math.max(1, Number.parseInt(params.get("page")??"1",10)||1));
    const role = params.get("role");
    const demo = params.get("demo");
    const letter = params.get("letter") ?? "";
    if (letter && !/^\p{L}$/u.test(letter)) return json({},400);
    const date = (key: string) => {
      const raw = params.get(key);
      if(!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
      const value = new Date(raw);
      return Number.isFinite(value.getTime()) && value.toISOString().slice(0,10)===raw
        ? new Date(raw + "T00:00:00+05:00") : undefined;
    };
    const from=date("from"),to=date("to");
    if(to)to.setUTCDate(to.getUTCDate()+1);
    const sorting = params.get("sort");
    const where: Prisma.UserWhereInput = {
      status: Object.prototype.hasOwnProperty.call(AccountStatus,status) ? status : undefined,
      role: role==="admin" ? "ADMIN" : role==="user" ? "STUDENT" : undefined,
      isDemo: demo==="only" ? true : demo==="hide" ? false : undefined,
      AND: [
        ...(letter ? [{ OR: [{ username: { startsWith: letter, mode: "insensitive" as const } }, { fullName: { startsWith: letter, mode: "insensitive" as const } }] }] : []),
        ...(sorting === "progress" ? [{ OR: [{ isDemo: true }, { studentLinks: { some: { adminId: actor, active: true } } }] }] : []),
      ],
      createdAt: from||to ? {gte:from,lt:to} : undefined,
      OR:query?["username","fullName","email"].map(field=>({[field]:{contains:query,mode:"insensitive"}})):undefined,
    };
    const order: Prisma.UserOrderByWithRelationInput =
      sorting === "name" || sorting === "name-desc" ? {fullName:{sort:sorting==="name"?"asc":"desc",nulls:"last"}} :
      sorting === "activity" ? {lastSeenAt:{sort:"desc",nulls:"last"}} :
      sorting === "progress" ? {progress:{_count:"desc"}} : {createdAt:{sort:"desc",nulls:"last"}};
    const [items,total]=await db().$transaction([db().user.findMany({where,select,orderBy:[order,{username:"asc"}],skip:(page-1)*20,take:20}),db().user.count({where})]);
    return json({items,total,page});
  }
  const body=await readJson(request,4096);
  if(!body)return json({},400);
  if(request.method==="DELETE"){
    const id = typeof body.id === "string" && body.id.length <= 100 ? body.id : "";
    if (!id || Object.keys(body).length !== 1) return json({},400);
    return db().$transaction(async tx => {
      const deleted = await tx.user.deleteMany({ where: { id, isDemo: true, role: "STUDENT" } });
      if (!deleted.count) return json({},404);
      await tx.adminEvent.create({ data: { actor, student: id, action: "demo.delete", reference: id } });
      return json({});
    });
  }
  if(request.method==="POST"){
    const days=body.days;
    if(typeof days!=="number" || !Number.isInteger(days) || days<1 || days>90)return json({},400);
    const code=randomBytes(24).toString("base64url"), id=randomUUID();
    await db().$transaction([
      db().invitation.create({data:{id,creatorId:actor,digest:invitationDigest(code),expiresAt:new Date(Date.now()+days*86400000)}}),
      db().adminEvent.create({data:{actor,student:"",action:"invitation.create",reference:id}}),
    ]);
    return json({code},201);
  }
  const id=typeof body.id==="string"?body.id:"";
  if(!id)return json({},400);
  return db().$transaction(async tx=>{
    if(body.action==="revoke"){
      const count=await tx.invitation.updateMany({where:{id,creatorId:actor,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
      if(!count.count)return json({},409);
      await tx.adminEvent.create({data:{actor,student:"",action:"invitation.revoke",reference:id}});
      return json({});
    }
    const current=await tx.user.findUnique({where:{id},select:{status:true,role:true}});
    if(!current)return json({},404);
    if(current.role==="ADMIN")return json({},403);
    if(body.action==="metadata"){
      if(typeof body.fullName!=="string" || body.fullName.trim().length>100)return json({},400);
      await tx.user.update({where:{id,role:"STUDENT"},data:{fullName:body.fullName.trim()||null}});
      await tx.adminEvent.create({data:{actor,student:id,action:"account.metadata",reference:id}});
      return json({});
    }
    const status=body.status as AccountStatus;
    if(!transitions[current.status].includes(status))return json({},409);
    const updated=await tx.user.updateMany({where:{id,status:current.status,role:"STUDENT"},data:{status}});
    if(!updated.count)return json({},409);
    if(status!=="ACTIVE")await tx.session.deleteMany({where:{userId:id}});
    await tx.adminEvent.create({data:{actor,student:id,action:"account."+status,reference:id}});
    return json({});
  });
}

async function endpoint(request: Request) {
  try { return await handle(request); } catch { return json({error:"adminUnavailable"},500); }
}
export {endpoint as GET,endpoint as DELETE,endpoint as POST,endpoint as PATCH};
