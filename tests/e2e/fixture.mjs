import { readFileSync } from "node:fs";
import { createPrisma } from "../../lib/prisma.ts";

const database = new URL(process.env.TEST_DATABASE_URL);
const origin = new URL(process.env.TEST_APP_ORIGIN);
if (database.hostname !== "127.0.0.1" || origin.hostname !== "127.0.0.1") {
  throw new Error("Browser fixtures require a local test database and application.");
}
const input = JSON.parse(readFileSync(0, "utf8"));
if (!["cleanup","admin"].includes(process.argv[2]) || !/^qa-[0-9a-f-]{36}$/.test(input.username)) {
  throw new Error("Invalid test fixture.");
}
const db = createPrisma(database.toString());
try {
  if(process.argv[2]==="admin"){
    await db.user.update({where:{username:input.username},data:{role:"ADMIN",isAdmin:true}});
  }else{
    const user=await db.user.findUnique({where:{username:input.username},select:{id:true}});
    if(user)await db.adminEvent.deleteMany({where:{actor:user.id}});
    await db.user.deleteMany({where:{username:input.username}});
  }
  console.log("{}");
} finally {
  await db.$disconnect();
}
