import { WORKSPACE_ID } from "@/lib/workspace-id";
import {prisma} from "@/lib/db";
import {materializeLegacyWorkspace,normalizedStorageEnabled} from "@/lib/workspace-storage";
import {logger} from "@/lib/logger";

/** Materializes compatible snapshots only after normalized conversion is disabled on every replica. */
async function main(){
  if(normalizedStorageEnabled()||process.env.RAILWATCH_STORAGE_ROLLBACK!=="true")throw new Error("Disable normalized storage on every backend, then set RAILWATCH_STORAGE_ROLLBACK=true for this command.");
  const row=await prisma.railWorkspace.findUnique({where:{id:WORKSPACE_ID},select:{storageVersion:true}});
  const converted=row?.storageVersion===2&&await prisma.$transaction(tx=>materializeLegacyWorkspace(tx),{timeout:60000});
  logger.info("storage.legacy_materialized",{converted:Boolean(converted)});
}
try{await main();}finally{await prisma.$disconnect();}
