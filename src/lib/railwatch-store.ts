import { WORKSPACE_ID, lockWorkspace } from "./workspace-id";
import {storedPlanner,workspacePayload,normalizedStorageEnabled} from "./workspace-storage";
import {saveNormalizedPatch} from "./workspace-patch";
import { indexDay, syncJourneyIndex } from "./journey-index";
import { mergeWorkspace, sameContent, WorkspaceConflict } from "./workspace-merge";
import { getProviderConfiguration,telegramConfigured } from "./provider-config";
import { telegramRecipient } from "./telegram";
import { getFeaturePolicy } from "./settings";
import type { FeaturePolicy } from "./feature-policy";
import { prisma } from "./db";
import {expiredTicketFiles} from "./ticket-retention";
import {logger} from "./logger";
import { decryptSecret } from "./crypto";
import { ApiError } from "./http";
import { plannerForFile } from "./planner-file";
import { DEFAULT_BOOKING_RULES, EMPTY_PLANNER, bookingRulesOf, extendRoutines, reconcileJourneyLifecycle, migratePlanner, plannerSchema, todayIST, type Planner } from "./travel-planner";

/** Checks the plans are consistent and applies shared booking rules. */
export function validateWorkspace(value: unknown): Planner {
  const planner = migratePlanner(value);
  for (const items of [planner.journeys, planner.rules, planner.holidays]) if (new Set(items.map(x => x.id)).size !== items.length) throw new ApiError(400,"Duplicate record identifiers.");
  if (planner.journeys.some(j => j.from.toLowerCase() === j.to.toLowerCase())) throw new ApiError(400,"Choose different departure and arrival stations.");
  for (const r of planner.rules) if (r.linkedRuleId) { const linked = planner.rules.find(x => x.id === r.linkedRuleId); if (!linked || linked.id === r.id || linked.linkedRuleId !== r.id || linked.from.toLowerCase() !== r.to.toLowerCase() || linked.to.toLowerCase() !== r.from.toLowerCase()) throw new ApiError(400,"Linked routines must have opposite routes and reciprocal links."); }
  const days = planner.settings.bookingWindowDays;
  return plannerSchema.parse({ ...planner, journeys: planner.journeys.map(j => ({...j,windowDays:days,snoozedUntil:undefined,bookingRules:planner.settings.bookingRules,originOffset:0,bookingDateOverride:undefined})), rules:planner.rules.map(r=>({...r,windowDays:days})) });
}
/** IRCTC's booking times from the app's settings, or nothing while they are the usual ones. */
export function policyBookingRules(policy:FeaturePolicy){return bookingRulesOf({opensAt:policy.bookingOpensAt,tatkalDaysBefore:policy.tatkalDaysBefore,tatkalAcAt:policy.tatkalAcAt,tatkalNonAcAt:policy.tatkalNonAcAt});}
/** Applies the app's settings and the current Telegram connection. */
export function applyAccountSettings(planner:Planner,policy:FeaturePolicy,telegram:{chatId:string|null;enabled:boolean;providerId:string}|null=null,telegramProviderId?:string):Planner {
const rules=policyBookingRules(policy);
return {...planner,settings:{...planner.settings,telegramChatId:policy.telegramEnabled&&policy.remindersEnabled?telegramRecipient(telegram,telegramProviderId):"",telegramProviderId:telegramProviderId??"",telegramEnabled:Boolean(policy.telegramEnabled&&policy.remindersEnabled&&telegramRecipient(telegram,telegramProviderId)),weekStartsOn:policy.weekStartsOn,routineHorizonMode:policy.routineHorizonMode,routineMonthsAhead:policy.routineMonthsAhead,routineTicketCount:policy.routineTicketCount,bookingWindowDays:policy.bookingWindowDays,bookingRules:rules},journeys:planner.journeys.map(j=>({...j,windowDays:policy.bookingWindowDays,bookingRules:rules,originOffset:0,bookingDateOverride:undefined})),rules:planner.rules.map(r=>({...r,windowDays:policy.bookingWindowDays}))};
}
/** Loads the plans and reconciles routines, journey lifecycle, and expired ticket files atomically. */
export async function loadWorkspace(now = new Date()) {
  const policy=await getFeaturePolicy();const config=await getProviderConfiguration();const telegramProviderId=telegramConfigured(config)?config.telegram!.id:undefined;
  let deletedFiles=0;const result=await prisma.$transaction(async tx => {
    await lockWorkspace(tx);
    const telegram=await tx.railTelegram.findUnique({where:{id: WORKSPACE_ID}});
    const initial=applyAccountSettings(EMPTY_PLANNER,policy,telegram,telegramProviderId);
    const existing = await tx.railWorkspace.findUnique({where:{id: WORKSPACE_ID}});
    if (!existing) { const record = await tx.railWorkspace.create({data:{payload:workspacePayload(initial,normalizedStorageEnabled()?2:1),storageVersion:normalizedStorageEnabled()?2:1}}); await syncJourneyIndex(tx,initial,record.version,now);return {planner:initial,revision:record.version}; }
    const planner=await storedPlanner(tx,existing); const retention=expiredTicketFiles(reconcileJourneyLifecycle(extendRoutines(applyAccountSettings(planner,policy,telegram,telegramProviderId),todayIST(now)),todayIST(now)),todayIST(now));const extended=retention.planner;
    if(retention.ids.length){const removed=await tx.railFile.deleteMany({where:{id:{in:retention.ids}}});deletedFiles=removed.count;}
    if (!sameContent({...extended,journeys:[...extended.journeys].sort((a,b)=>a.id.localeCompare(b.id))},{...planner,journeys:[...planner.journeys].sort((a,b)=>a.id.localeCompare(b.id))})) { const record=await tx.railWorkspace.update({where:{id: WORKSPACE_ID},data:{payload:workspacePayload(extended,existing.storageVersion===2||normalizedStorageEnabled()?2:1),storageVersion:existing.storageVersion===2||normalizedStorageEnabled()?2:1,version:{increment:1}}}); await syncJourneyIndex(tx,extended,record.version,now);return {planner:extended,revision:record.version}; }
    if(existing.listVersion!==existing.version||existing.listDay!==indexDay(now)||existing.storageVersion===1&&normalizedStorageEnabled()){await syncJourneyIndex(tx,planner,existing.version,now);if(existing.storageVersion===1&&normalizedStorageEnabled())await tx.railWorkspace.update({where:{id: WORKSPACE_ID},data:{payload:workspacePayload(planner,2),storageVersion:2}});}
    return {planner,revision:existing.version};
  },{timeout:60000});
  if(deletedFiles)logger.info("tickets.retention_deleted",{files:deletedFiles});
  return result;
}
/** The settings kept for the whole app that travel in an exported file. */
export function settingsFromFile(planner:Planner){const s=planner.settings,rules=s.bookingRules??DEFAULT_BOOKING_RULES;return {bookingWindowDays:s.bookingWindowDays,bookingOpensAt:rules.opensAt,tatkalDaysBefore:rules.tatkalDaysBefore,tatkalAcAt:rules.tatkalAcAt,tatkalNonAcAt:rules.tatkalNonAcAt,weekStartsOn:s.weekStartsOn===1?1 as const:0 as const,routineHorizonMode:s.routineHorizonMode,routineMonthsAhead:s.routineMonthsAhead,routineTicketCount:s.routineTicketCount};}
/** The plans as one file for Export, including snoozed reminders. */
export async function exportWorkspace(now=new Date()){const {planner}=await loadWorkspace(now);return plannerForFile(planner,await prisma.railReminderPause.findMany({select:{journeyId:true,until:true}}),now);}
/** Merges compatible concurrent edits, and persists the encrypted workspace atomically. */
export async function saveWorkspace(value: unknown, revision: number, base?: unknown, partial=false, restore=false) {
  const input=plannerSchema.parse(value);
  // A restored file brings its own booking rules and planning settings; a normal save keeps the ones in Settings.
  const restored=restore?settingsFromFile(input):undefined;
  const policy={...await getFeaturePolicy(),...restored};const config=await getProviderConfiguration();const telegramProviderId=telegramConfigured(config)?config.telegram!.id:undefined;
  if(partial){await loadWorkspaceMetadata();const mode=await prisma.railWorkspace.findUnique({where:{id: WORKSPACE_ID},select:{storageVersion:true}});if(mode?.storageVersion===2)return saveNormalizedPatch(input,revision,base,policy,telegramProviderId);}
  let deletedFiles=0;const result=await prisma.$transaction(async tx => {
    await lockWorkspace(tx); const telegram=await tx.railTelegram.findUnique({where:{id: WORKSPACE_ID}});
    let planner=validateWorkspace(applyAccountSettings(input,policy,telegram,telegramProviderId));
    const current=await tx.railWorkspace.findUnique({where:{id: WORKSPACE_ID}});
    if (!current) throw new ApiError(409,"Reload your workspace before saving.","VERSION_CONFLICT");
    if (!restore && (partial || current.version !== revision)) {
      if (!base) throw new ApiError(409,"Your plans changed in another session. Reload the latest version before saving.","VERSION_CONFLICT");
      try {
        const original=validateWorkspace(applyAccountSettings(plannerSchema.parse(base),policy,telegram,telegramProviderId));
        const latest=validateWorkspace(applyAccountSettings(await storedPlanner(tx,current),policy,telegram,telegramProviderId));
        planner=validateWorkspace(mergeWorkspace(original,planner,latest));
      } catch(error) { if(error instanceof WorkspaceConflict) throw new ApiError(409,error.message,"VERSION_CONFLICT"); throw error; }
    }
    planner=reconcileJourneyLifecycle(extendRoutines(planner,todayIST()),todayIST());
    const retention=expiredTicketFiles(planner,todayIST());planner=retention.planner;
    if(retention.ids.length){const removed=await tx.railFile.deleteMany({where:{id:{in:retention.ids}}});deletedFiles=removed.count;}
    const files=planner.journeys.flatMap(j=>j.attachments??[]);
    if (new Set(files.map(f=>f.id)).size !== files.length) throw new ApiError(400,"Each attachment must belong to one journey.");
    const owned=await tx.railFile.findMany({where:{id:{in:files.map(f=>f.id)}},select:{id:true,name:true,type:true,size:true}});
    if(files.some(f=>!owned.some(o=>o.id===f.id&&o.name===f.name&&o.type===f.type&&o.size===f.size)))throw new ApiError(400,"Upload the original ticket files before saving their details.","MISSING_ATTACHMENT");
    // Re-evaluate deferred jobs on the next worker pass when quiet-hour preferences change.
    if(JSON.stringify((await storedPlanner(tx,current,[])).settings.quietHours)!==JSON.stringify(planner.settings.quietHours))await tx.railJob.updateMany({where:{state:"PENDING",deferredUntil:{not:null}},data:{dueAt:new Date()}});
    const record=await tx.railWorkspace.update({where:{id: WORKSPACE_ID},data:{payload:workspacePayload(planner,current.storageVersion),version:{increment:1}}});
    if(restored){
      await tx.appSettings.update({where:{id:"global"},data:restored});
      await tx.railReminderPause.deleteMany({});
      const now=new Date(),pauses=input.journeys.flatMap(j=>{const until=j.snoozedUntil?new Date(j.snoozedUntil):undefined;return until&&until>now&&planner.journeys.some(x=>x.id===j.id)?[{journeyId:j.id,until}]:[];});
      if(pauses.length)await tx.railReminderPause.createMany({data:pauses});
      // PDFs of the plans that were replaced.
      const removed=await tx.railFile.deleteMany({where:{id:{notIn:files.map(f=>f.id)}}});deletedFiles+=removed.count;
    }
    await syncJourneyIndex(tx,planner,record.version);
    return {planner:partial?{...planner,journeys:planner.journeys.filter(j=>input.journeys.some(i=>i.id===j.id))}:planner,revision:record.version};
  },{timeout:60000});
  if(deletedFiles)logger.info("tickets.retention_deleted",{files:deletedFiles});
  return result;
}

/** Loads everything but the trips without decrypting every journey on an already reconciled day. */
export async function loadWorkspaceMetadata(now=new Date()){
  const row=await prisma.railWorkspace.findUnique({where:{id: WORKSPACE_ID}});
  if(row&&row.listVersion===row.version&&row.listDay===indexDay(now)&&!(row.storageVersion===1&&normalizedStorageEnabled())){
    const stored=JSON.parse(decryptSecret(row.listPayload)!);const policy=await getFeaturePolicy(),config=await getProviderConfiguration();
    const telegram=await prisma.railTelegram.findUnique({where:{id: WORKSPACE_ID}});
    const applied=applyAccountSettings(stored,policy,telegram,telegramConfigured(config)?config.telegram!.id:undefined);
    if(sameContent(applied,stored))return {planner:applied,revision:row.version,partial:true};
  }
  const loaded=await loadWorkspace(now);return {...loaded,planner:{...loaded.planner,journeys:[]},partial:true};
}
