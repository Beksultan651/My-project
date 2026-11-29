import { randomUUID } from "node:crypto";
import { getToken, json, readJson, sameOrigin } from "@/lib/finance-http";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getPrisma } from "@/lib/prisma";
import { dayAt, marketPrice } from "@/lib/market-math";
const integer = (v: unknown,min:number,max:number): v is number => typeof v==="number" && Number.isInteger(v) && v>=min && v<=max;

async function endpoint(request:Request) {
 try {
  if ((request.method!=="GET"||request.headers.has("origin"))&&!sameOrigin(request)) return json({},403);
  const viewer=await getFinanceAccountDb().session(getToken(request));
  if(!viewer)return json({},401);
  const db=getPrisma();
  if(!await db.user.count({where:{id:viewer.id,role:"ADMIN",status:"ACTIVE"}}))return json({},403);
  if(request.method==="GET"){
    const [instruments,scenarios,settings]=await Promise.all([db.instrument.findMany({orderBy:{symbol:"asc"},take:80}),db.scenario.findMany({orderBy:{startsAt:"desc"},take:100}),db.simSettings.findUnique({where:{id:1}})]);
    const accounts = await db.simAccount.findMany({
      where: { learner: { role: "STUDENT", OR: [
        { isDemo: true }, { studentLinks: { some: { adminId: viewer.id, active: true } } },
      ] } },
      take: 100, orderBy: { userId: "asc" },
      select: { userId: true, cash: true, startingCash: true,
        learner: { select: { username: true, fullName: true, isDemo: true } },
        positions: { select: { quantity: true, cost: true, symbol: true, instrument: true } } },
    });
    const day = dayAt(Date.now());
    const now = Date.now();
    const active = scenarios.find(s => s.startsAt.getTime() <= now && s.endsAt.getTime() > now);
    const leaderboard = accounts.map(account => {
      const value = account.positions.reduce((sum, position) =>
        sum + marketPrice(position.instrument, day, active) * BigInt(position.quantity), account.cash);
      return { userId: account.userId, name: account.learner.fullName || account.learner.username,
        isDemo: account.learner.isDemo, cash: account.cash, value, profit: value - account.startingCash,
        positions: account.positions.map(({ symbol, quantity, cost }) => ({ symbol, quantity, cost })) };
    }).sort((a, b) => a.profit > b.profit ? -1 : a.profit < b.profit ? 1 : a.userId.localeCompare(b.userId));
    return json(JSON.parse(JSON.stringify({instruments,scenarios,settings,leaderboard},(_,v)=>typeof v==="bigint"?v.toString():v)));
  }
  const b=await readJson(request,4096);
  if(!b)return json({},400);
  return db.$transaction(async tx=>{
    let reference="";
    if(b.action==="settings"){
      if(Object.keys(b).length!==3||typeof b.initialCash!=="string"||!/^\d{1,12}$/.test(b.initialCash)||!integer(b.feeBps,0,1000))return json({},400);
      const initialCash=BigInt(b.initialCash);
      await tx.simSettings.upsert({where:{id:1},create:{id:1,initialCash,feeBps:b.feeBps},update:{initialCash,feeBps:b.feeBps}});
      reference="1";
    }else if(b.action==="scenario"){
      if(Object.keys(b).some(k=>!["action","name","startsAt","endsAt","stockBps","yieldBps"].includes(k))||typeof b.name!=="string"||!b.name.trim()||b.name.length>80||typeof b.startsAt!=="string"||typeof b.endsAt!=="string"||!integer(b.stockBps,-9000,10000)||!integer(b.yieldBps,-10000,10000))return json({},400);
      const startsAt=new Date(b.startsAt),endsAt=new Date(b.endsAt);
      if(!Number.isFinite(startsAt.getTime())||!Number.isFinite(endsAt.getTime())||startsAt>=endsAt)return json({},400);
      reference=randomUUID();
      await tx.scenario.create({data:{id:reference,name:b.name.trim(),startsAt,endsAt,stockBps:b.stockBps,yieldBps:b.yieldBps}});
    }else if(b.action==="instrument"){
      const fields=["action","symbol","name","sector","kind","basePrice","seed","driftBps","swingBps","couponBps","yieldBps","maturityMonth","enabled"];
      if(Object.keys(b).some(k=>!fields.includes(k))||typeof b.symbol!=="string"||!/^[A-Z0-9]{2,10}$/.test(b.symbol)||typeof b.name!=="string"||!b.name.trim()||b.name.length>80||typeof b.sector!=="string"||!b.sector.trim()||b.sector.length>80||(b.kind!=="STOCK"&&b.kind!=="BOND")||typeof b.basePrice!=="string"||!/^\d{1,10}$/.test(b.basePrice)||BigInt(b.basePrice)===0n||!integer(b.seed,0,1000000)||!integer(b.driftBps,-100,100)||!integer(b.swingBps,0,5000)||!integer(b.couponBps,0,5000)||!integer(b.yieldBps,0,5000)||!integer(b.maturityMonth,0,12000)||typeof b.enabled!=="boolean")return json({},400);
      const data={name:b.name.trim(),sector:b.sector.trim(),kind:b.kind as "STOCK" | "BOND",basePrice:BigInt(b.basePrice),seed:b.seed,driftBps:b.driftBps,swingBps:b.swingBps,couponBps:b.couponBps,yieldBps:b.yieldBps,maturityMonth:b.maturityMonth,enabled:b.enabled};
      const old=await tx.instrument.findUnique({where:{symbol:b.symbol},include:{_count:{select:{positions:true,orders:true}}}});
      // Historical holdings and order records require stable financial contract terms.
      if(old&&(old._count.positions||old._count.orders)&&(old.kind!==data.kind||old.basePrice!==data.basePrice||old.couponBps!==data.couponBps||old.maturityMonth!==data.maturityMonth))return json({},409);
      await tx.instrument.upsert({where:{symbol:b.symbol},create:{symbol:b.symbol,...data},update:data});
      reference=b.symbol;
    }else return json({},400);
    await tx.adminEvent.create({data:{actor:viewer.id,student:"",action:"market."+b.action,reference}});
    return json({});
  });
 }catch{return json({},503);}
}
export {endpoint as GET,endpoint as POST};
