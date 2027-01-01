import { WORKSPACE_ID, lockWorkspaceForReading } from "./workspace-id";
import {z} from "zod";
import type {Prisma} from "@prisma/client";
import {prisma} from "./db";
import {decryptSecret,stableHash} from "./crypto";
import {ApiError} from "./http";
import {ensureJourneyIndex} from "./journey-pages";
import {storedPlanner} from "./workspace-storage";
import {addDays,daysBetween,isDay,todayIST,type Journey} from "./travel-planner";
import {BOOK_MANY_AT,clashes,missingReturns,ticketsToCancel,waitlistedTrips} from "./do-next";

export const planningQuerySchema=z.object({view:z.enum(["dashboard","calendar"]),from:z.string().refine(isDay).optional(),to:z.string().refine(isDay).optional(),cursor:z.string().max(512).default("")});
export type PlanningQuery=z.infer<typeof planningQuerySchema>;
export type CalendarCounts=Record<string,{journeys:number;bookings:number;cancellations:number}>;
/** Do next warnings worked out from every upcoming trip: overlapping trips, booked trips with no way back, and WL/RAC tickets. */
export type DashboardWarnings={clashes:[Journey,Journey][];noReturn:Journey[];waitlisted:Journey[];secondTickets:Journey[];bookMany:boolean};
/** What's planned and booked from today for one regular trip. */
export type RoutineCounts=Record<string,{planned:number;booked:number}>;
export type DashboardView={/** Trips inside the booking window, soonest first. */window?:Journey[];/** Trips on upcoming days off, kept or not. */onDaysOff?:Journey[];routines?:RoutineCounts;remindersOn?:boolean;revision:number;conflicts:Journey[];warnings?:DashboardWarnings;totals:{booked:number;ready:number;completed:number;toCancel:number;attention:number;upcoming:number;noTicket?:number};attention:Journey[];upcoming:Journey[];bookingSoon:Journey[];week:CalendarCounts};
export type CalendarView={revision:number;journeys:Journey[];counts:CalendarCounts;total:number;nextCursor:string|null};
/** Decrypts only the explicitly selected index records. */
function decode(rows:{payload:string}[]){return rows.map(row=>JSON.parse(decryptSecret(row.payload)!) as Journey);}
/** Loads exact per-day counts independently of the calendar's loaded record batches. */
async function calendarCounts(tx:Prisma.TransactionClient,from:string,to:string){
  const counts:CalendarCounts={};
  const entry=(day:string)=>counts[day]??(counts[day]={journeys:0,bookings:0,cancellations:0});
  const travel=await tx.railJourney.groupBy({by:["date","status"],where:{archived:false,date:{gte:from,lte:to},status:{in:["booked","needs_booking","cancellation_needed"]}},_count:{_all:true}});
  for(const row of travel){entry(row.date).journeys+=row._count._all;if(row.status==="cancellation_needed")entry(row.date).cancellations+=row._count._all;}
  const bookings=await tx.railJourney.groupBy({by:["bookingDate"],where:{archived:false,status:"needs_booking",bookingDate:{gte:from,lte:to}},_count:{_all:true}});
  for(const row of bookings)entry(row.bookingDate).bookings+=row._count._all;
  return counts;
}
/** Returns bounded dashboard previews or calendar batches from one consistent snapshot. */
export async function readPlanningView(input:PlanningQuery,now=new Date()):Promise<DashboardView|CalendarView>{
  if(input.view==="calendar"&&(!input.from||!input.to||input.to<input.from||daysBetween(input.from,input.to)>41))throw new ApiError(400,"Choose a calendar range of up to six weeks.","INVALID_RANGE");
  await ensureJourneyIndex(now);
  return prisma.$transaction(async tx=>{
    await lockWorkspaceForReading(tx);
    const workspace=await tx.railWorkspace.findUniqueOrThrow({where:{id: WORKSPACE_ID},select:{version:true,payload:true,storageVersion:true}}),revision=workspace.version;
    const today=todayIST(now),active={archived:false};
    if(input.view==="dashboard"){
      const [totals]=await tx.$queryRaw<DashboardView["totals"][]>`SELECT
        (COUNT(*) FILTER (WHERE status='booked' AND date>=${today}))::int AS booked,
        (COUNT(*) FILTER (WHERE status='needs_booking' AND date>=${today} AND "bookingAt"<=${now}))::int AS ready,
        (COUNT(*) FILTER (WHERE status='completed'))::int AS completed,
        (COUNT(*) FILTER (WHERE status='cancellation_needed' AND date>=${today}))::int AS "toCancel",
        (COUNT(*) FILTER (WHERE status='cancellation_needed' OR (status='needs_booking' AND date>=${today} AND "bookingAt"<=${now})))::int AS attention,
        (COUNT(*) FILTER (WHERE date>=${today} AND (status='booked' OR (status='needs_booking' AND "bookingAt"<=${now}))))::int AS upcoming,
        (COUNT(*) FILTER (WHERE status='booked' AND date>=${today} AND NOT "hasTicket"))::int AS "noTicket"
        FROM "RailJourney" WHERE NOT archived`;
      const open:Prisma.RailJourneyWhereInput={...active,date:{gte:today},status:"needs_booking",bookingAt:{lte:now}};
      const ready=await tx.railJourney.findMany({where:open,orderBy:[{date:"asc"},{id:"asc"}],take:30,select:{payload:true}});
      const cancelling=await tx.railJourney.findMany({where:{...active,status:"cancellation_needed"},orderBy:[{date:"asc"},{id:"asc"}],take:30-ready.length,select:{payload:true}});
      const upcoming=await tx.railJourney.findMany({where:{...active,date:{gte:today},OR:[{status:"booked"},{status:"needs_booking",bookingAt:{lte:now}}]},orderBy:[{date:"asc"},{id:"asc"}],take:4,select:{payload:true}});
      const bookingSoon=await tx.railJourney.findMany({where:{...active,status:"needs_booking",date:{gte:today},bookingAt:{gt:now}},orderBy:[{bookingAt:"asc"},{id:"asc"}],take:4,select:{payload:true}});
      const week=await calendarCounts(tx,today,addDays(today,6));
      // Travel week counts match actionable upcoming travel, excluding future booking windows.
      const weekUpcoming=await tx.railJourney.groupBy({by:["date"],where:{...active,date:{gte:today,lte:addDays(today,6)},OR:[{status:"booked"},{status:"needs_booking",bookingAt:{lte:now}}]},_count:{_all:true}});
      for(const value of Object.values(week))value.journeys=0;
      for(const row of weekUpcoming)(week[row.date]??(week[row.date]={journeys:0,bookings:0,cancellations:0})).journeys=row._count._all;
      // Plan 3.1: planned or booked trips on upcoming time off, unless the user chose to keep them.
      const meta=await storedPlanner(tx,workspace,[]),holidays=meta.holidays.map(h=>h.date).filter(d=>d>=today);
      const onTimeOff=holidays.length?await tx.railJourney.findMany({where:{...active,date:{in:[...new Set(holidays)].slice(0,400)},status:{in:["needs_booking","booked"]}},orderBy:[{date:"asc"},{id:"asc"}],take:20,select:{payload:true}}):[];
      const onDaysOff=decode(onTimeOff),conflicts=onDaysOff.filter(j=>!j.timeOffKept);
      // Whether any reminder channel is on (a device or Telegram).
      const [pushes,telegram]=await Promise.all([tx.railPush.count({where:{}}),tx.railTelegram.findUnique({where:{id: WORKSPACE_ID},select:{enabled:true,chatId:true}})]);
      const remindersOn=pushes>0||Boolean(telegram?.enabled&&telegram.chatId);
      // Every upcoming trip (bounded) for the Do next warnings; there are dozens, not thousands.
      const trips=decode(await tx.railJourney.findMany({where:{...active,date:{gte:today},status:{in:["needs_booking","booked"]}},orderBy:[{date:"asc"},{id:"asc"}],take:500,select:{payload:true}}));
      const warnings:DashboardWarnings={clashes:clashes(trips,today).slice(0,5),noReturn:missingReturns(trips,today,meta.settings.bookingWindowDays).slice(0,3),waitlisted:waitlistedTrips(trips,today).slice(0,5),secondTickets:ticketsToCancel(trips,today).slice(0,5),bookMany:totals.ready>=BOOK_MANY_AT};
      const routines:RoutineCounts={};
      for(const j of trips)if(j.ruleId){const c=routines[j.ruleId]??(routines[j.ruleId]={planned:0,booked:0});if(j.status==="booked")c.booked++;else c.planned++;}
      const until=addDays(today,Math.max(7,meta.settings.bookingWindowDays));
      return {window:trips.filter(j=>j.date<=until).slice(0,120),onDaysOff,routines,remindersOn,revision,conflicts,warnings,totals,attention:decode([...ready,...cancelling]),upcoming:decode(upcoming),bookingSoon:decode(bookingSoon),week};
    }
    const from=input.from!,to=input.to!,query=stableHash(JSON.stringify({...input,cursor:""}));
    let after:string|undefined;
    if(input.cursor){let cursor:{id:string;revision:number;query:string};try{cursor=z.object({id:z.string().min(1),revision:z.number().int(),query:z.string()}).parse(JSON.parse(Buffer.from(input.cursor,"base64url").toString()));}catch{throw new ApiError(400,"Refresh this calendar.","INVALID_CURSOR");}if(cursor.query!==query)throw new ApiError(400,"The calendar range changed. Refresh this view.","INVALID_CURSOR");if(cursor.revision!==revision)throw new ApiError(409,"Your journeys changed. Refresh this view.","VERSION_CONFLICT");after=cursor.id;if(!await tx.railJourney.findUnique({where:{id:after},select:{id:true}}))throw new ApiError(400,"Refresh this calendar.","INVALID_CURSOR");}
    const where:Prisma.RailJourneyWhereInput={...active,OR:[{date:{gte:from,lte:to},status:{in:["booked","needs_booking","cancellation_needed"]}},{bookingDate:{gte:from,lte:to},status:"needs_booking"}]};
    const rows=await tx.railJourney.findMany({where,orderBy:{id:"asc"},take:201,...(after?{cursor:{id:after},skip:1}:{}),select:{id:true,payload:true}});
    return {revision,journeys:decode(rows.slice(0,200)),counts:await calendarCounts(tx,from,to),total:await tx.railJourney.count({where}),nextCursor:rows.length>200?Buffer.from(JSON.stringify({id:rows[199].id,revision,query})).toString("base64url"):null};
  },{timeout:60000});
}
