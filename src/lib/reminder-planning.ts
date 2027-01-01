import { WORKSPACE_ID, lockWorkspace } from "./workspace-id";
import type {Prisma} from "@prisma/client";
import type {reminderJobs} from "./railwatch-jobs";
import type {FeaturePolicy} from "./feature-policy";
import {prisma} from "./db";
import {encryptSecret,decryptSecret} from "./crypto";
import {loadWorkspaceMetadata,applyAccountSettings} from "./railwatch-store";
import {storedPlanner} from "./workspace-storage";
import {todayIST,type Journey} from "./travel-planner";
import {bellActive,clearResolvedNotifications,planCurrentNotifications} from "./current-notifications";

/** Marks current job identities and creates them in bounded SQL batches under the lock. */
async function persistJobs(tx:Prisma.TransactionClient,generation:number,jobs:ReturnType<typeof reminderJobs>,now:Date){
  for(let i=0;i<jobs.length;i+=500){const chunk=jobs.slice(i,i+500),keys=chunk.map(j=>j.key),missed=chunk.filter(j=>j.dueAt.getTime()<now.getTime()-86400000).map(j=>j.key);
    await tx.railJob.updateMany({where:{state:"CANCELLED",key:{in:keys}},data:{state:"PENDING",attempts:0,lastError:null,lease:null,leaseUntil:null,retryRequestedAt:null,deferredUntil:null}});
    await tx.railJob.updateMany({where:{state:{in:["PENDING","FAILED","MISSED","SENDING"]},key:{in:keys}},data:{planGeneration:generation}});
    await tx.railJob.updateMany({where:{state:{in:["PENDING","FAILED"]},retryRequestedAt:null,deferredUntil:null,key:{in:missed}},data:{state:"MISSED",lease:null,leaseUntil:null,lastError:"The scheduled time passed before this reminder could be delivered."}});
    await tx.railJob.createMany({data:chunk.map(({key,kind,dueAt,message,journeyId,type})=>({key,kind,dueAt,planGeneration:generation,state:missed.includes(key)?"MISSED":"PENDING",payload:encryptSecret(JSON.stringify({message,journeyId,reminderType:type}))})),skipDuplicates:true});
  }
}
/** Plans reminders from current settings and 200-record journey batches without a giant key list. */
export async function planReminders(policy:FeaturePolicy,telegramProviderId:string|undefined,now:Date,jobsFor:typeof reminderJobs){
  await loadWorkspaceMetadata(now);
  await prisma.$transaction(async tx=>{
    await lockWorkspace(tx);
    const row=await tx.railWorkspace.findUniqueOrThrow({where:{id: WORKSPACE_ID}});
    const metadata=applyAccountSettings(await storedPlanner(tx,row,[]),policy,await tx.railTelegram.findUnique({where:{id: WORKSPACE_ID}}),telegramProviderId);
    const devices=(await tx.railPush.findMany({where:{},select:{id:true}})).map(d=>d.id);
    const generation=row.planGeneration+1;
    const active=new Set<string>();
    const plan=async(journeys:Journey[])=>{for(const j of journeys)if(!j.archivedAt&&j.date>=todayIST(now)&&(j.status==="needs_booking"||j.status==="cancellation_needed"||bellActive(metadata,j)))active.add(j.id);const actual=policy.remindersEnabled?jobsFor({...metadata,journeys},now,devices).filter(j=>(j.kind!=="TELEGRAM"||policy.telegramEnabled)):[];await persistJobs(tx,generation,actual,now);if(policy.remindersEnabled)await planCurrentNotifications(tx,{...metadata,journeys},now);};
    if(row.storageVersion===2){let after:string|undefined;for(;;){const rows=await tx.railJourney.findMany({where:{archived:false,status:{in:["needs_booking","cancellation_needed","booked"]},date:{gte:todayIST(now)},...(after?{id:{gt:after}}:{})},orderBy:{id:"asc"},take:200,select:{id:true,payload:true}});if(!rows.length)break;await plan(rows.map(j=>JSON.parse(decryptSecret(j.payload)!) as Journey));after=rows.at(-1)!.id;if(rows.length<200)break;}}
    else {const full=await storedPlanner(tx,row);for(let i=0;i<full.journeys.length;i+=200)await plan(full.journeys.slice(i,i+200));}
    await clearResolvedNotifications(tx,active,now);
    await tx.railReminderPause.deleteMany({where:{until:{lte:now}}});
    await tx.railJob.updateMany({where:{state:{in:["PENDING","FAILED","MISSED"]},OR:[{planGeneration:null},{planGeneration:{not:generation}}]},data:{state:"CANCELLED",lease:null,leaseUntil:null}});
    await tx.railWorkspace.update({where:{id: WORKSPACE_ID},data:{planGeneration:generation}});
  },{timeout:60000});
}
