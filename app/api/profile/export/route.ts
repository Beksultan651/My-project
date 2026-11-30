import { getToken, json, sameOrigin } from "@/lib/finance-http";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getPrisma } from "@/lib/prisma";
import { csvDocument } from "@/lib/csv";

export async function GET(request: Request) {
  if (request.headers.has("origin") && !sameOrigin(request)) return json({},403);
  const format = new URL(request.url).searchParams.get("format");
  if (format !== "json" && format !== "csv") return json({},400);
  try {
    const viewer = await getFinanceAccountDb().session(getToken(request));
    if (!viewer) return json({},401);
    const userId = viewer.id;
    const data = await getPrisma().$transaction(async tx => ({
      profile: await tx.user.findMany({where:{id:userId},select:{id:true,username:true,role:true,status:true,fullName:true,email:true,createdAt:true}}),
      ledger: await tx.ledger.findMany({where:{userId}}),
      accounts: await tx.account.findMany({where:{userId},orderBy:{position:"asc"}}),
      categories: await tx.category.findMany({where:{userId},orderBy:{position:"asc"}}),
      transactions: await tx.transaction.findMany({where:{userId},orderBy:{position:"asc"}}),
      goals: await tx.goal.findMany({where:{userId},orderBy:{position:"asc"}}),
      budgets: await tx.budget.findMany({where:{userId}}),
      progress: await tx.lessonProgress.findMany({where:{userId}}),
      assignments: await tx.learningTask.findMany({where:{assigneeId:userId}}),
      complaints: await tx.complaint.findMany({where:{userId}}),
      supervision: await tx.supervision.findMany({where:{studentId:userId}}),
      grants: await tx.virtualGrant.findMany({where:{studentId:userId}}),
      messages: await tx.coachMessage.findMany({where:{studentId:userId}}),
      simAccount: await tx.simAccount.findMany({where:{userId}}),
      positions: await tx.simPosition.findMany({where:{userId}}),
      orders: await tx.simOrder.findMany({where:{userId}}),
      payments: await tx.simPayment.findMany({where:{userId}})
    }),{isolationLevel:"RepeatableRead",timeout:30000});
    const stringify = (value:unknown) => JSON.stringify(value,(_,v)=>typeof v==="bigint"?v.toString():v);
    const snapshot = {version:1,exportedAt:new Date().toISOString(),moneyUnit:"minor",data};
    let output: string;
    if(format==="json")output=stringify(snapshot);
    else {
      const rows:string[][]=[["section","record","field","value (money in minor units)"]];
      for(const [section,records] of Object.entries(data)){
        for(const [index,record] of records.entries()){
          for(const [field,value] of Object.entries(record)){
            const cell=value===null?"":value instanceof Date?value.toISOString():typeof value==="object"?stringify(value):String(value);
            rows.push([section,String(index+1),field,cell]);
          }
        }
      }
      output=csvDocument(rows);
    }
    return new Response(output,{headers:{"Content-Type":format==="csv"?"text/csv; charset=utf-8":"application/json; charset=utf-8","Cache-Control":"private, no-store","Content-Disposition":'attachment; filename="qarjy-export.'+format+'"',"X-Content-Type-Options":"nosniff"}});
  } catch {return json({error:"serverUnavailable"},503);}
}
