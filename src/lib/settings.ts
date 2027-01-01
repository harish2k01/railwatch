import { prisma } from "@/lib/db";
/** Ensures the singleton instance settings record exists and returns it. */
export async function getAppSettings(){await prisma.appSettings.createMany({data:[{id:"global"}],skipDuplicates:true});return prisma.appSettings.findUniqueOrThrow({where:{id:"global"}});}

import type { FeaturePolicy } from "./feature-policy";
/** Picks the settings the browser may see. */
export function publicPolicy(s:Omit<FeaturePolicy,"weekStartsOn"|"routineHorizonMode">&{weekStartsOn:number;routineHorizonMode:string}):FeaturePolicy{return {weekStartsOn:s.weekStartsOn===1?1:0,routineHorizonMode:s.routineHorizonMode==="count"?"count":"months",routineMonthsAhead:s.routineMonthsAhead,routineTicketCount:s.routineTicketCount,bookingWindowDays:s.bookingWindowDays,bookingOpensAt:s.bookingOpensAt,tatkalDaysBefore:s.tatkalDaysBefore,tatkalAcAt:s.tatkalAcAt,tatkalNonAcAt:s.tatkalNonAcAt,remindersEnabled:s.remindersEnabled,telegramEnabled:s.telegramEnabled,googleCalendarEnabled:s.googleCalendarEnabled,ticketUploadsEnabled:s.ticketUploadsEnabled,calendarExportEnabled:s.calendarExportEnabled};}
/** Loads shared instance limits and enabled features. */
export async function getFeaturePolicy(){return publicPolicy(await getAppSettings());}
