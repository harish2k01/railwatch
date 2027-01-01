import {expect,it} from "vitest";
import {telegramBookingMessage} from "./message-templates";
import {journeySchema} from "./travel-planner";
it("includes booking dates without private ticket details",()=>{const j=journeySchema.parse({id:"j",from:"CNB",to:"NDLS",date:"2026-12-01",status:"needs_booking",train:"",travelClass:"",windowDays:60,originOffset:0,departure:"20:00",pnr:"1234567890",notes:"Private notes"});const t=telegramBookingMessage(j);expect(t).toContain("CNB → NDLS");expect(t).toContain("1 December 2026");expect(t).toContain("2 October 2026");expect(t).not.toContain(j.pnr);expect(t).not.toContain(j.notes);});
