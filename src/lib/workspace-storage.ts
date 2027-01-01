import { WORKSPACE_ID, lockWorkspace } from "./workspace-id";
import type {Prisma,RailWorkspace} from "@prisma/client";
import {decryptSecret,encryptSecret} from "./crypto";
import {migratePlanner,type Planner,type Journey} from "./travel-planner";

/** Enables conversion only after every backend replica supports normalized storage. */
export function normalizedStorageEnabled(){return process.env.RAILWATCH_NORMALIZED_STORAGE!=="false";}
/** Encodes metadata alone for normalized storage and preserves the legacy format otherwise. */
export function workspacePayload(planner:Planner,storageVersion:number){return encryptSecret(JSON.stringify(storageVersion===2?{...planner,journeys:[]}:planner));}
/** Reads either storage format, selecting only requested journey rows for narrow operations. */
export async function storedPlanner(db:Pick<Prisma.TransactionClient,"railJourney">,record:Pick<RailWorkspace,"payload"|"storageVersion">,ids?:string[]):Promise<Planner>{
  const planner=migratePlanner(JSON.parse(decryptSecret(record.payload)!));
  if(record.storageVersion!==2)return ids?{...planner,journeys:planner.journeys.filter(j=>ids.includes(j.id))}:planner;
  const rows=await db.railJourney.findMany({where:{...(ids?{id:{in:ids}}:{})},orderBy:{id:"asc"},select:{payload:true}});
  return {...planner,journeys:rows.map(row=>JSON.parse(decryptSecret(row.payload)!) as Journey)};
}
/** Rebuilds a legacy snapshot under the lock before an older backend is restored. */
export async function materializeLegacyWorkspace(db:Prisma.TransactionClient,){
  await lockWorkspace(db);
  const row=await db.railWorkspace.findUniqueOrThrow({where:{id: WORKSPACE_ID}});if(row.storageVersion!==2)return false;
  const planner=await storedPlanner(db,row);
  await db.railWorkspace.update({where:{id: WORKSPACE_ID},data:{payload:workspacePayload(planner,1),storageVersion:1,version:{increment:1},listVersion:row.version+1}});return true;
}
