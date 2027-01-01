import { encryptSecret } from "./crypto";
import { journeyLink } from "./journey-links";
import {nextAccountBatch,planAccountReminders} from "./reminder-planning";
import {storedPlanner} from "./workspace-storage";
import {reminderJourneyId} from "./reminder-reference";
import { quietHoursResume } from "./notification-controls";
import { sendBrowserPush } from "./browser-push";

import {logger} from "./logger";
import { pollTelegram } from "./telegram-polling";
import { getProviderConfiguration,telegramConfigured } from "./provider-config";
import {telegramBookingMessage} from "./message-templates";
import { sendTelegram } from "./telegram";
import { createHash,randomUUID } from "node:crypto";
import { prisma } from "./db";
import { sendBookingEmail } from "./mail";
import { getDeliveryConfiguration } from "./settings";
import { getFeaturePolicy } from "./settings";
import { applyAccountSettings } from "./railwatch-store";
import { scheduledReminders,bookingTimeLabel,bookingInstant,todayIST,formatDay,bookingDay,type Journey,type Planner } from "./travel-planner";
import { syncGoogleCalendars } from "./railwatch-google";
import { chartTime, effectiveTicketStatus, pnrNudgeTimes, tatkalBackupAt } from "./pnr-status";
import { checklistLeft, checklistNudgeAt } from "./checklists";
import { pollMailboxes } from "./ticket-mail";
/** Builds durable reminder identities and due times from active journey preferences. */
/** When to send the chart-check reminder: 4 hours before a confirmed departure, for booked RAC or waitlisted tickets only. */
/** 15 minutes after the chart is usually prepared, for booked RAC or waitlisted tickets with a known departure. */
export function chartCheckAt(j:{status:string;ticketStatus?:"CNF"|"RAC"|"WL";pnr?:string;pnrStatus?:import("./pnr-status").PnrSnapshot;currentStatus?:string;departureConfirmed?:boolean;departure:string;date:string}){const status=effectiveTicketStatus({...j,pnr:j.pnr??""});if(j.status!=="booked"||(status!=="WL"&&status!=="RAC")||!j.departureConfirmed)return undefined;const chart=chartTime(j);return chart&&new Date(chart.getTime()+15*60000);}
/** 15 minutes before a planned trip's booking window opens, unless turned off in settings or for this trip. */
export function countdownAt(planner:Planner,j:Journey){
  if(planner.settings.bookingCountdown===false||j.status!=="needs_booking")return undefined;
  const own=j.reminderOverride?.mode!=="inherit"&&j.reminderOverride?j.reminderOverride:planner.rules.find(r=>r.id===j.ruleId)?.reminderOverride;
  if(own?.mode==="off")return undefined;
  return new Date(bookingInstant(j).getTime()-15*60000);
}
/** "opens in 15 minutes, at 8:00 AM IST", or that it is open when the reminder goes out late. */
export function countdownText(j:Journey,now:Date){
  const left=Math.ceil((bookingInstant(j).getTime()-now.getTime())/60000),what=j.bookingType==="tatkal"?"Tatkal booking":"Booking",trip=`for ${j.from} to ${j.to} on ${formatDay(j.date,{day:"numeric",month:"long"})}`;
  if(left<=0)return `${what} is open now ${trip}. Book on IRCTC.`;
  const minutes=Math.min(left,15);
  return `${what} opens in ${minutes} ${minutes===1?"minute":"minutes"}, at ${bookingTimeLabel(j)}, ${trip}. Log in to IRCTC now.`;
}
/** Reminders tied to a minute are sent even in quiet hours; waiting for the morning would make them useless. */
export const ignoresQuietHours=(type:ReminderType)=>type==="countdown"||type==="tatkal";
/** When a push stops being worth showing: a phone switched on after this gets nothing instead of a stale reminder. */
export function usefulUntil(type:ReminderType,j:Journey,now:Date){
  const at=now.getTime(),hour=3600000;
  const leaves=j.departureConfirmed?new Date(`${j.date}T${j.departure}:00+05:30`).getTime():new Date(`${j.date}T23:59:00+05:30`).getTime();
  // The countdown says how many minutes are left, so it is only true until booking opens.
  if(type==="countdown"){const opens=bookingInstant(j).getTime();return new Date(opens>at?opens:at+hour);}
  if(type==="tatkal")return new Date(at+hour);
  return new Date(Math.min(at+12*hour,leaves));
}
export function reminderJobs(planner:Planner,now:Date,emailRecipient?:string,deviceIds:string[]=[]){
  const result:{key:string;kind:string;dueAt:Date;journeyId:string;message:string;deviceId?:string;type:ReminderType}[]=[];
  const channels=[...deviceIds.map(id=>"PUSH:"+id),...(planner.settings.emailEnabled&&emailRecipient?["EMAIL"]:[]),...(planner.settings.telegramEnabled?["TELEGRAM"]:[])];
  for(const j of planner.journeys){
    // One chart-check reminder shortly after the chart is usually prepared, for RAC or waitlisted tickets.
    const chart=chartCheckAt(j);
    if(chart&&chart.getTime()>now.getTime()-3600000&&!j.archivedAt)for(const channel of channels.filter(c=>c!=="EMAIL")){const kind=channel.startsWith("PUSH:")?"PUSH":channel,deviceId=kind==="PUSH"?channel.slice(5):undefined;
      const identity=JSON.stringify([`${j.id}:chart-2025`,j.date,j.departure,j.ticketStatus,kind,kind==="PUSH"?deviceId:kind==="EMAIL"?emailRecipient:kind==="TELEGRAM"?planner.settings.telegramProviderId:""]);
      result.push({type:"chart",key:createHash("sha256").update(identity).digest("hex"),kind,dueAt:chart,journeyId:j.id,message:`Chart check: the chart for your ${effectiveTicketStatus({...j,pnr:j.pnr??""})} ticket from ${j.from} to ${j.to} (${formatDay(j.date)}, ${j.departure} IST) is usually out by now. Check your PNR status.`,deviceId});}
    // PNR check nudges and the Tatkal backup reminder for booked trips still waitlisted or RAC (setting: pnrNudges).
    if(planner.settings.pnrNudges!==false&&!j.archivedAt){
      const status=effectiveTicketStatus(j),trip=`${j.from} to ${j.to} on ${formatDay(j.date)}`;
      const extra:[ReminderType,Date,string][]=[...pnrNudgeTimes(j,todayIST(now)).map(at=>["pnr",at,`Your ${status} ticket from ${trip} isn't confirmed yet. Check your PNR status.`] as [ReminderType,Date,string]),
        ...[tatkalBackupAt(j)].filter((at):at is Date=>Boolean(at)).map(at=>["tatkal",at,`Tatkal for your train opens at ${new Date(at.getTime()+15*60000).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:"Asia/Kolkata"})} IST. Your ${status} ticket from ${trip} isn't confirmed: book Tatkal as a backup.`] as [ReminderType,Date,string])];
      const left=j.departureConfirmed&&new Date(`${j.date}T${j.departure}:00+05:30`)<=now;
      for(const [type,dueAt,message] of extra){if(left||dueAt.getTime()<=now.getTime()-3600000)continue;
        for(const channel of channels.filter(c=>c!=="EMAIL")){const kind=channel.startsWith("PUSH:")?"PUSH":channel,deviceId=kind==="PUSH"?channel.slice(5):undefined;
          const identity=JSON.stringify([`${j.id}:${type}`,j.pnr,j.date,dueAt.toISOString(),kind,kind==="PUSH"?deviceId:kind==="TELEGRAM"?planner.settings.telegramProviderId:""]);
          result.push({type,key:createHash("sha256").update(identity).digest("hex"),kind,dueAt,journeyId:j.id,message,deviceId});}}
    }
    // The evening before a booked trip, while checklist items are still open (setting: checklistNudge).
    const packAt=planner.settings.checklistNudge!==false&&!j.archivedAt?checklistNudgeAt(j):undefined,left=packAt?checklistLeft(planner,j):[];
    if(packAt&&left.length&&packAt.getTime()>now.getTime()-3600000)for(const channel of channels.filter(c=>c!=="EMAIL")){const kind=channel.startsWith("PUSH:")?"PUSH":channel,deviceId=kind==="PUSH"?channel.slice(5):undefined;
      const identity=JSON.stringify([`${j.id}:checklist`,j.date,kind,kind==="PUSH"?deviceId:kind==="TELEGRAM"?[planner.settings.telegramProviderId,planner.settings.telegramChatId]:""]);
      result.push({type:"checklist",key:createHash("sha256").update(identity).digest("hex"),kind,dueAt:packAt,journeyId:j.id,message:`${left.length} ${left.length===1?"item":"items"} left on your checklist for ${j.from} to ${j.to} tomorrow: ${left.slice(0,4).join(", ")}${left.length>4?", …":""}.`,deviceId});}
    if(j.archivedAt||!["needs_booking","cancellation_needed"].includes(j.status)||j.date<todayIST(now))continue;
    // A heads-up 15 minutes before the window opens (setting: bookingCountdown), unless this trip's reminders are off.
    const opensAt=countdownAt(planner,j);
    if(opensAt&&opensAt.getTime()>now.getTime()-3600000)for(const channel of channels.filter(c=>c!=="EMAIL")){const kind=channel.startsWith("PUSH:")?"PUSH":channel,deviceId=kind==="PUSH"?channel.slice(5):undefined;
      const identity=JSON.stringify([`${j.id}:countdown`,bookingInstant(j).toISOString(),kind,kind==="PUSH"?deviceId:kind==="TELEGRAM"?[planner.settings.telegramProviderId,planner.settings.telegramChatId]:""]);
      result.push({type:"countdown",key:createHash("sha256").update(identity).digest("hex"),kind,dueAt:opensAt,journeyId:j.id,message:countdownText(j,now),deviceId});}
    // Retain a bounded recovery window; older schedules never auto-send externally.
    for(const time of scheduledReminders(planner,j,now)){const dueAt=new Date(time);if(dueAt.getTime()<now.getTime()-30*86400000)continue;
      const message=j.status==="cancellation_needed"?`Cancel your ticket from ${j.from} to ${j.to} for ${formatDay(j.date,{day:"numeric",month:"long",year:"numeric"})} through IRCTC, then confirm cancellation in RailWatch.`:`Book your train from ${j.from} to ${j.to} for ${formatDay(j.date,{day:"numeric",month:"long",year:"numeric"})}. Booking opens ${formatDay(bookingDay(j))} at ${bookingTimeLabel(j)}.`;
      for(const channel of [...deviceIds.map(id=>"PUSH:"+id),...(planner.settings.emailEnabled&&emailRecipient?["EMAIL"]:[]),...(planner.settings.telegramEnabled?["TELEGRAM"]:[])]){
        const kind=channel.startsWith("PUSH:")?"PUSH":channel,deviceId=kind==="PUSH"?channel.slice(5):undefined;
        const identity=JSON.stringify([j.status==="cancellation_needed"?`${j.id}:cancel`:j.id,j.from,j.to,j.date,time,kind,kind==="PUSH"?deviceId:kind==="EMAIL"?emailRecipient:kind==="TELEGRAM"?[planner.settings.telegramProviderId,planner.settings.telegramChatId]:""]);
        result.push({type:j.status==="cancellation_needed"?"cancellation":"booking",key:createHash("sha256").update(identity).digest("hex"),kind,dueAt,journeyId:j.id,message,deviceId});
      }
    }
  }return result;
}
/** What a reminder is about; booking and cancellation reminders have their own Telegram and email templates. */
export type ReminderType="booking"|"cancellation"|"chart"|"pnr"|"tatkal"|"countdown"|"checklist";
const REMINDER_TITLES:Record<ReminderType,string>={booking:"Booking Reminder",cancellation:"Cancellation Reminder",chart:"Chart Check",pnr:"PNR Check",tatkal:"Tatkal Backup",countdown:"Booking Opens Soon",checklist:"Checklist"};
/** How long finished reminder jobs are kept. */
export const JOB_HISTORY_DAYS=90;
/** Polls Telegram, refreshes workspaces, leases due reminders, and synchronizes calendars. */
export async function processRailWatch(now=new Date()){
  // A pod can stop during its final permitted attempt; do not leave its job stuck.
  await prisma.railJob.updateMany({where:{state:"SENDING",attempts:{gte:5},leaseUntil:{lt:now}},data:{state:"FAILED",lease:null,leaseUntil:null,lastError:"Delivery was interrupted on its final automatic attempt. Review before retrying."}});
  await pollTelegram();
  // Once an hour, forget finished reminders more than 90 days past their time (delivery stats only look back 24 hours).
  if(now.getUTCMinutes()===0){const purged=await prisma.railJob.deleteMany({where:{state:{in:["SENT","CANCELLED","SUPPRESSED","MISSED"]},dueAt:{lt:new Date(now.getTime()-JOB_HISTORY_DAYS*86400000)}}});if(purged.count)logger.info("reminder.history_purged",{count:purged.count});}
  const policy=await getFeaturePolicy();const config=await getProviderConfiguration();const telegramProviderId=telegramConfigured(config)?config.telegram!.id:undefined;
  const batch=await nextAccountBatch();let planningFailures=0;
  for(const {userId} of batch.accounts){try{await planAccountReminders(userId,policy,telegramProviderId,now,reminderJobs);}catch(error){planningFailures++;logger.error("scheduler.account_failed",{accountId:userId,errorType:error instanceof Error?error.name:"UnknownError"});}}
  await prisma.railOperations.upsert({where:{id:"scheduler"},create:{id:"scheduler",accountCursor:batch.cursor},update:{accountCursor:batch.cursor}});
  const available={dueAt:{lte:now},attempts:{lt:5},OR:[{state:"PENDING"},{state:"FAILED"},{state:"SENDING",leaseUntil:{lt:now}}]};
  const jobs=await prisma.railJob.findMany({where:available,orderBy:{dueAt:"asc"},take:100});let sent=0,failedRun=0;
  for(const job of jobs){const lease=randomUUID();const claim=await prisma.railJob.updateMany({where:{id:job.id,...available},data:{state:"SENDING",lease,leaseUntil:new Date(Math.max(Date.now(),now.getTime())+120000),attempts:{increment:1}}});if(!claim.count)continue;
    try{
      const currentPolicy=await getFeaturePolicy();const currentConfig=await getProviderConfiguration();const workspace=await prisma.railWorkspace.findUnique({where:{userId:job.userId},include:{user:{select:{isActive:true,phoneNumber:true,email:true,emailVerifiedAt:true}}}});const planner=workspace?applyAccountSettings(await storedPlanner(prisma,job.userId,workspace,[reminderJourneyId(job.payload)??""]),currentPolicy,workspace.user.phoneNumber??"",await prisma.railTelegram.findUnique({where:{userId:job.userId}}),telegramConfigured(currentConfig)?currentConfig.telegram!.id:undefined):undefined;
      const actual=currentPolicy.remindersEnabled&&(job.kind!=="TELEGRAM"||currentPolicy.telegramEnabled)&&planner&&workspace?.user.isActive?reminderJobs(planner,now,workspace.user.emailVerifiedAt?workspace.user.email:undefined,(await prisma.railPush.findMany({where:{userId:job.userId},select:{id:true}})).map(d=>d.id)).find(j=>j.key===job.key):undefined;
      if(!actual){await prisma.railJob.updateMany({where:{id:job.id,lease},data:{state:"CANCELLED",lease:null,leaseUntil:null}});continue;}
      if(!job.retryRequestedAt&&!job.deferredUntil&&actual.dueAt.getTime()<now.getTime()-86400000){await prisma.railJob.updateMany({where:{id:job.id,lease},data:{state:"MISSED",lease:null,leaseUntil:null}});continue;}
      const pause=await prisma.railReminderPause.findUnique({where:{userId_journeyId:{userId:job.userId,journeyId:actual.journeyId}}});
      const quiet=ignoresQuietHours(actual.type)?null:quietHoursResume(planner!.settings.quietHours,now);
      const resume=Math.max(pause?.until.getTime()??0,quiet?.getTime()??0);
      if(resume>now.getTime()){await prisma.railJob.updateMany({where:{id:job.id,lease},data:{state:"PENDING",attempts:{decrement:1},dueAt:new Date(resume),deferredUntil:new Date(resume),lease:null,leaseUntil:null,lastError:null}});logger.info("reminder.deferred",{jobId:job.id,kind:job.kind,reason:pause&&pause.until>now?"snooze":"quiet_hours"});continue;}
      if(job.kind==="EMAIL"&&!(await getDeliveryConfiguration()).smtpUrl){await prisma.railJob.updateMany({where:{id:job.id,lease},data:{state:"PENDING",attempts:{decrement:1},dueAt:new Date(now.getTime()+300000),lastError:"Email setup is incomplete.",lease:null,leaseUntil:null}});continue;}
      const journey=planner!.journeys.find(j=>j.id===actual.journeyId)!;
      if(job.kind==="PUSH")await sendBrowserPush(job.userId,actual.deviceId!,actual.message,"railwatch-journey-"+actual.journeyId,journey.status==="needs_booking"?"booking":"none",usefulUntil(actual.type,journey,now));
      if(job.kind==="EMAIL"){const result=await sendBookingEmail(workspace!.user.email,journey);if(!result.sent)throw new Error("Email setup is incomplete.");}
      const providerId=job.kind==="TELEGRAM"?await sendTelegram(planner!.settings.telegramChatId,actual.type==="booking"||actual.type==="cancellation"?telegramBookingMessage(journey):`🚆 RailWatch · ${REMINDER_TITLES[actual.type]}\n\n${actual.message}`,planner!.settings.telegramProviderId,`${process.env.APP_URL??"http://localhost:3000"}${journeyLink(journey.id)}`):undefined;
      await prisma.railJob.updateMany({where:{id:job.id,lease},data:{state:"SENT",sentAt:now,providerId,lastError:null,deferredUntil:null,lease:null,leaseUntil:null}});sent++;logger.info("reminder.delivered",{jobId:job.id,kind:job.kind});
    }catch(error){failedRun++;logger.error("reminder.delivery_failed",{jobId:job.id,kind:job.kind,attempt:job.attempts,errorType:error instanceof Error?error.name:"UnknownError"});await prisma.railJob.updateMany({where:{id:job.id,lease},data:{state:"FAILED",dueAt:new Date(now.getTime()+Math.min(60,2**(job.attempts+1))*60000),lastError:"Delivery failed. Check the provider configuration.",lease:null,leaseUntil:null}});}
  }
  if(failedRun)await alertAdmins(failedRun,now).catch(error=>logger.error("ops.alert_failed",{errorType:error instanceof Error?error.name:"UnknownError"}));
  const calendars=await syncGoogleCalendars();const mailboxes=await pollMailboxes(now).catch(error=>{logger.error("mail.poll_failed",{errorType:error instanceof Error?error.name:"UnknownError"});return 0;});return {accounts:batch.accounts.length,sent,calendars,...(mailboxes?{mailboxes}:{}),...(planningFailures?{planningFailures}:{})};
}

/** Tells administrators in their bell when reminders fail to send (at most once an hour). */
async function alertAdmins(failed:number,now:Date){
  const admins=await prisma.user.findMany({where:{role:"ADMIN",isActive:true},select:{id:true}});
  if(!admins.length)return;
  const hour=now.toISOString().slice(0,13);
  const message=`${failed} ${failed===1?"reminder":"reminders"} failed to send. Open Settings → System health to see which channel and why.`;
  await prisma.railNotification.createMany({data:admins.map(a=>({userId:a.id,key:"ops-delivery-failed-"+hour,dueAt:now,payload:encryptSecret(JSON.stringify({journeyId:"",message}))})),skipDuplicates:true});
  logger.warn("ops.delivery_failures",{failed,admins:admins.length});
}
