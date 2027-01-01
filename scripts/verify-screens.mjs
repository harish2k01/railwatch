import {chromium} from '@playwright/test';
import {expect} from './browser-expect.mjs';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import pg from 'pg';

// Every screen at phone, tablet and desktop widths in both themes, and long lists without losing trips.
const url=process.env.E2E_URL??'http://127.0.0.1:3102';
assert.equal(process.env.RUN_E2E,'1');
assert.ok(['localhost','127.0.0.1'].includes(new URL(url).hostname)&&new URL(process.env.DATABASE_URL).pathname.endsWith('_test'));
const sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();await sql.query('TRUNCATE "RailWorkspace", "RailJourney", "RailFile", "RailJob", "RailNotification", "RailReminderPause", "RailPush", "RailTelegram", "RailGoogle", "AppSettings", "RateLimitBucket"');await sql.end();
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL??(process.env.CI?undefined:'chrome'),headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});const page=await context.newPage();page.setDefaultTimeout(30000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const api=async(path,method='get',data)=>context.request[method](url+path,{headers:{Origin:url},data});
const load=async()=>(await(await api('/api/railwatch/workspace')).json()).data;
const save=async change=>{const state=await load();change(state.planner);const done=await api('/api/railwatch/workspace','put',state);assert.equal(done.status(),200,await done.text());};
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date()),after=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),day=n=>after(today,n);
const trip=(id,status,date,over={})=>({id,from:'MDU',to:'MS',date,departure:'20:00',train:'',pnr:'',travelClass:'SL',windowDays:60,originOffset:0,status,notes:'',...over});
const shot=name=>page.screenshot({path:`build/railwatch-qa/screens-${name}.png`,animations:'disabled'});
const fits=async what=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:what+' fits'}).toBeLessThanOrEqual(1);
const answer=yes=>{page.removeAllListeners('dialog');let asked=0;page.on('dialog',d=>{asked++;void(yes?d.accept():d.dismiss());});return()=>asked;};
const open=name=>page.getByRole('button',{name:new RegExp('^Open '+name)});
try{
  // This device's reminders: only a real push service is accepted.
  const curve=createECDH('prime256v1');curve.generateKeys();const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/railwatch-isolated-test',keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
  assert.equal((await api('/api/railwatch/push','post',{action:'subscribe',subscription})).status(),200);
  assert.equal((await(await api('/api/railwatch/push','post',{action:'status',endpoint:subscription.endpoint})).json()).data.subscribed,true);
  assert.equal((await api('/api/railwatch/push','post',{action:'subscribe',subscription:{...subscription,endpoint:'https://localhost/private'}})).status(),400);
  assert.equal((await api('/api/railwatch/push','post',{action:'remove',endpoint:subscription.endpoint})).status(),200);

  // The first screen of an empty RailWatch plans a trip there and back.
  for(const width of [1280,390]){await page.setViewportSize({width,height:844});await page.goto(url+'/?welcome');await expect(page.getByRole('heading',{name:'Where do you travel regularly?',exact:true})).toBeVisible();await fits('First run '+width);await shot('first-run-'+width);}
  const welcome=page.getByRole('dialog',{name:'Where do you travel regularly?'});await welcome.getByLabel('From',{exact:true}).fill('AAA');await welcome.getByLabel('To',{exact:true}).fill('BBB');await welcome.getByRole('group',{name:'I go on'}).getByRole('button',{name:'Fri'}).click();await welcome.getByRole('group',{name:'I come back on'}).getByRole('button',{name:'Sun'}).click();
  await expect(welcome.getByText(/^First trip Fri/)).toBeVisible();await welcome.getByRole('button',{name:'Plan these trips',exact:true}).click();await expect(welcome).toHaveCount(0);const planned=(await load()).planner;assert.deepEqual(planned.rules.map(r=>r.from).sort(),['AAA','BBB']);assert.ok(planned.journeys.length>20);

  // Next month holds one of each calendar event.
  const first=new Date(`${today.slice(0,7)}-01T00:00:00Z`);first.setUTCMonth(first.getUTCMonth()+1);const month=n=>`${first.toISOString().slice(0,7)}-${String(n).padStart(2,'0')}`;
  await save(p=>{p.journeys=[
    trip('next','booked',day(1),{trainNumber:'12632',coach:'B2',seat:'42',berth:'LOWER',departure:'04:22',departureConfirmed:true,pnr:'1234567890',ticketStatus:'CNF'}),
    trip('wait','booked',day(6),{from:'MS',to:'MDU',ticketStatus:'WL',currentStatus:'WL 4',pnr:'1234567891'}),trip('cancel','cancellation_needed',day(8)),trip('book','needs_booking',day(20)),trip('later','needs_booking',day(75)),trip('gone','completed',day(-40),{fare:{total:520}}),
    trip('cal-planned','needs_booking',month(10),{from:'PLN',to:'PLE'}),trip('cal-booked','booked',month(11),{from:'BKG',to:'BKE'}),trip('cal-cancel','cancellation_needed',month(12),{from:'CXL',to:'CXE'}),trip('cal-opens','needs_booking',after(month(15),60),{from:'OPN',to:'OPE'})];
    p.holidays=[{id:'off',name:'Calendar holiday',date:month(14),type:'company'}];
    p.rules=[{id:'rule',name:'Weekend home',from:'MDU',to:'MS',start:day(140),end:null,weekdays:[5],intervalWeeks:1,recurrence:{frequency:'weekly',interval:1,monthlyPattern:'date',dayOfMonth:1,ordinal:1,weekday:5},paused:false,excludedDates:[],departure:'20:00',returnDeparture:'20:00',returnAfterDays:null,returnTrain:'',returnOriginOffset:0,train:'',travelClass:'',originOffset:0,windowDays:60}];});
  for(const theme of ['light','dark']){
    await save(p=>{p.settings.theme=theme;});
    for(const width of [320,390,820,1280]){
      await page.setViewportSize({width,height:844});
      for(const [name,path] of [['today','/'],['trips','/trips'],['calendar','/trips?view=calendar'],['past','/trips?view=past'],['trip','/trips?journey=next'],['plan','/plan'],['tickets','/tickets'],['settings','/settings']]){
        await page.goto(url+path);await page.getByRole('heading',{level:1}).first().waitFor();await expect(page.locator('[data-theme]').first()).toHaveAttribute('data-theme',theme);await fits(`${theme} ${width} ${path}`);
        if(width===390||width===1280)await shot(`${name}-${width}-${theme}`);
      }
      const bar=page.getByRole('navigation',{name:'Main'}).filter({visible:true});await expect(bar).toHaveCount(1);
      for(const link of await bar.getByRole('link').all()){const box=await link.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width,'Main links fit '+width);if(width<=390)assert.ok(box.height>=44,'Main links fit a thumb');}
    }
  }

  // Today: the next trip shows what its ticket knows, and the list starts at the top of what needs doing.
  await page.setViewportSize({width:390,height:844});await page.goto(url+'/');
  const pass=page.getByRole('region',{name:'Next trip',exact:true});for(const text of ['Confirmed','04:22','B2','42 Lower','12632'])await expect(pass).toContainText(text);
  const todo=page.getByRole('region',{name:'Do next',exact:true});await expect(todo).toContainText('WL 4');
  await todo.getByRole('article').filter({hasText:'Cancel ticket'}).first().getByRole('button',{name:'Cancel ticket'}).click();await expect(page).toHaveURL(/journey=cancel/);
  // Cancelled by mistake: Undo puts it back.
  answer(true);await page.getByRole('button',{name:'Cancelled it',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Marked cancelled'})).toBeVisible();await page.getByRole('button',{name:'Undo',exact:true}).click();await expect.poll(async()=>(await load()).planner.journeys.find(j=>j.id==='cancel').status).toBe('cancellation_needed');
  await page.getByRole('button',{name:'Back',exact:true}).click();await expect(page.getByRole('heading',{level:1,name:'Today'})).toBeVisible();

  // Trip page: a pasted SMS updates the status; unsaved edits ask first; back returns to the same place.
  await page.goto(url+'/trips');await open('Chennai Egmore → Madurai').first().waitFor();await page.evaluate(()=>window.scrollTo(0,150));await open('Chennai Egmore → Madurai').first().click();
  await page.getByRole('button',{name:'Update ticket status',exact:true}).click();await page.getByLabel('Ticket status',{exact:true}).fill('nonsense');await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('alert').first()).toContainText('Type a status like');
  await page.getByLabel('Ticket status',{exact:true}).fill('RAC 2');await page.getByRole('button',{name:'Save',exact:true}).click();await expect.poll(async()=>(await load()).planner.journeys.find(j=>j.id==='wait').currentStatus).toBe('RAC 2');
  await page.getByRole('button',{name:'Edit',exact:true}).click();const form=page.getByRole('dialog');await form.locator('details:has(textarea[name=notes])').evaluate(el=>{el.open=true;});await form.getByLabel('Notes',{exact:true}).fill('Window side');
  const kept=answer(false);await form.getByRole('button',{name:'Close dialog',exact:true}).click();assert.equal(kept(),1);await expect(form).toBeVisible();answer(true);
  await form.getByRole('button',{name:/^Save/}).click();await expect(form).toHaveCount(0);await expect(page.getByText('Window side',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Back',exact:true}).click();await expect(page.getByRole('heading',{level:1,name:'Trips'})).toBeVisible();await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(100);
  await page.goto(url+'/trips?journey=not-here');await expect(page.getByText('This trip isn’t here any more.')).toBeVisible();await expect(page).toHaveURL(url+'/trips');
  // Marking a trip booked can be undone, too.
  await page.goto(url+'/trips?journey=book');await page.getByRole('button',{name:'Mark booked',exact:true}).click();await expect(page.getByRole('button',{name:'Mark booked',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Undo',exact:true}).click();await expect(page.getByRole('button',{name:'Mark booked',exact:true})).toBeVisible();

  // Calendar: five kinds of event, filters, and a dated new trip.
  for(const theme of ['light','dark']){
    await save(p=>{p.settings.theme=theme;});await page.setViewportSize({width:1280,height:900});await page.goto(url+'/trips?view=calendar');await page.getByRole('button',{name:'Next month',exact:true}).click();
    const grid=page.getByRole('region',{name:new RegExp(first.toLocaleDateString('en-GB',{month:'long',timeZone:'UTC'}))}),event=text=>grid.getByText(text,{exact:true});
    const events=['to PLE','to BKE','to CXE','Book for '+new Date(after(month(15),60)+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}),'Calendar holiday'];
    for(const text of events)await expect(event(text)).toBeVisible();
    assert.equal(new Set(await Promise.all(events.map(text=>event(text).evaluate(el=>getComputedStyle(el).backgroundColor)))).size,5,'Each kind of event has its own colour');
    await page.getByRole('button',{name:'Days off',exact:true}).click();await expect(event('Calendar holiday')).toHaveCount(0);await page.getByRole('button',{name:'Days off',exact:true}).click();await expect(event('Calendar holiday')).toBeVisible();
    await grid.getByRole('button',{name:/^\w+,? 20 /}).click();await page.getByRole('button',{name:'Plan trip',exact:true}).click();await expect(page.getByRole('dialog').getByLabel('Date',{exact:true})).toHaveValue(month(20));await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    await page.setViewportSize({width:390,height:844});await grid.getByRole('button',{name:/^\w+,? 10 /}).click();await expect(page.getByText('to book',{exact:false}).last()).toBeVisible();await shot('calendar-day-'+theme);
  }

  // Settings forms ask before closing with unsaved changes, save, and show the new value.
  await page.setViewportSize({width:1280,height:900});await page.goto(url+'/settings/workspace');await expect(page).toHaveURL(url+'/settings');const sheet=page.getByRole('dialog');
  await page.getByRole('button',{name:'Booking opens',exact:true}).click();const days=sheet.getByRole('spinbutton',{name:'Opens this many days before travel',exact:true});await days.fill('61');
  const warned=answer(false);await sheet.getByRole('button',{name:'Close dialog',exact:true}).click();assert.equal(warned(),1);await expect(days).toBeVisible();answer(true);await sheet.getByRole('button',{name:'Save',exact:true}).click();await expect(sheet).toHaveCount(0);await expect(page.getByText('61 days before',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Booking opens',exact:true}).click();await days.fill('60');await sheet.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByText('60 days before',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Quiet hours',exact:true}).click();await sheet.getByLabel('Hold reminders during these hours').check();await sheet.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByText('22:00 to 07:00',{exact:true})).toBeVisible();
  await page.getByRole('switch',{name:'PNR and Tatkal backup',exact:true}).click();await expect.poll(async()=>(await load()).planner.settings.pnrNudges).toBe(false);
  await page.getByRole('button',{name:'Plan regular trips',exact:true}).click();await sheet.getByLabel('Months',{exact:true}).fill('5');await sheet.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByText('5 months ahead',{exact:true})).toBeVisible();
  for(const name of ['Booking','Tatkal','Tickets to cancel','Delete ticket PDFs','Days off each week','Checklists','Google Calendar','Calendar link','Delivery details','Features']){await page.getByRole('button',{name:new RegExp('^'+name)}).first().click();await expect(sheet).toBeVisible();await sheet.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(sheet).toHaveCount(0);}
  // New trip: Tatkal times follow the class.
  await page.goto(url+'/trips');await page.getByRole('button',{name:'New trip',exact:true}).first().click();const fresh=page.getByRole('dialog');await fresh.getByLabel('Date',{exact:true}).fill(day(60));
  for(const [option,time] of [['Tatkal, AC (10:00)','at 10:00'],['Tatkal, non-AC (11:00)','at 11:00']]){await fresh.getByRole('combobox',{name:'Quota',exact:true}).click();await fresh.getByRole('option',{name:option,exact:true}).click();await expect(fresh.getByText(time,{exact:false}).first()).toBeVisible();}
  await fresh.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(fresh).toHaveCount(0);

  // Booking day: the trip is marked in one tap. A typed fare is kept.
  await page.goto(url+'/trips?journey=book');await page.getByRole('button',{name:'Book',exact:true}).first().click();const morning=page.getByRole('dialog',{name:'Booking day'});await expect(morning.getByRole('link',{name:'Open IRCTC',exact:true})).toBeVisible();await morning.getByLabel('Payment ready',{exact:true}).check();await shot('booking-day');
  await morning.getByRole('button',{name:'RAC',exact:true}).click();await expect.poll(async()=>{const j=(await load()).planner.journeys.find(j=>j.id==='book');return j.status+' '+j.ticketStatus;}).toBe('booked RAC');
  await page.getByRole('button',{name:'Edit',exact:true}).click();await fresh.locator('[data-ticket-details]>summary').click();await fresh.getByLabel('Fare (₹)',{exact:true}).fill('845.50');await fresh.getByLabel('Class',{exact:true}).click();await fresh.getByRole('option',{name:'AC 3 tier',exact:true}).click();await fresh.getByRole('button',{name:'Save trip',exact:true}).click();await expect(fresh).toHaveCount(0);
  const priced=(await load()).planner.journeys.find(j=>j.id==='book');assert.deepEqual([priced.fare,priced.travelClass],[{total:845.5},'3A']);

  // 210 more trips on one day: everything can be reached, and editing one keeps the rest.
  const far=day(90);await save(p=>{p.journeys.push(...Array.from({length:210},(_,i)=>trip('scale-'+i,i?'needs_booking':'booked',far,{from:'ScaleOrigin'+i,to:'ScaleEnd',notes:'Keep me',...(i?{}:{ruleId:'rule'})})));});
  assert.equal((await(await api('/api/railwatch/workspace?partial=1')).json()).data.planner.journeys.length,0);
  for(const width of [1280,390]){await page.setViewportSize({width,height:900});await page.goto(url+'/trips');await page.getByLabel('Search trips',{exact:true}).fill('ScaleOrigin');const rows=open('ScaleOrigin').filter({visible:true});await expect(rows.first()).toBeVisible();await page.getByRole('button',{name:'Show all 209',exact:true}).click();await expect(rows).toHaveCount(210);}
  await page.getByLabel('Search trips',{exact:true}).fill('ScaleOrigin209');await expect(open('ScaleOrigin').filter({visible:true})).toHaveCount(1);await open('ScaleOrigin209').filter({visible:true}).click();await page.getByRole('button',{name:'Edit',exact:true}).click();
  await form.locator('details:has(textarea[name=notes])').evaluate(el=>{el.open=true;});await form.getByLabel('Notes',{exact:true}).fill('Edited');await form.getByRole('button',{name:/^Save/}).click();await expect(form).toHaveCount(0);
  const scaled=(await load()).planner.journeys.filter(j=>j.id.startsWith('scale-'));assert.equal(scaled.length,210);assert.ok(scaled.every(j=>j.notes===(j.id==='scale-209'?'Edited':'Keep me')));
  await page.goto(url+'/trips?view=calendar');for(let i=0,to=(Number(far.slice(0,4))-Number(today.slice(0,4)))*12+Number(far.slice(5,7))-Number(today.slice(5,7));i<to;i++)await page.getByRole('button',{name:'Next month',exact:true}).click();
  await page.getByRole('button',{name:new RegExp(`^\\w+,? ${Number(far.slice(8))} ${new Date(far).toLocaleDateString("en-GB",{month:"long",timeZone:"UTC"})}`)}).click();await expect(page.getByText(/^ScaleOrigin\d+ → /i)).toHaveCount(210);
  // Pausing a regular trip removes only what isn't booked; an out-of-date removal is refused.
  await page.goto(url+'/plan');await page.getByRole('button',{name:'More for Weekend home',exact:true}).click();const before=await load();await page.getByRole('menuitem',{name:'Pause',exact:true}).click();await expect.poll(async()=>(await load()).planner.rules[0].paused).toBe(true);await expect(page.getByText('Paused',{exact:true})).toBeVisible();
  const paused=await load();assert.equal(paused.planner.journeys.filter(j=>j.id.startsWith('scale-')).length,210);assert.equal(paused.planner.journeys.find(j=>j.id==='scale-0').status,'booked');
  assert.equal((await api('/api/railwatch/routines','post',{action:'remove',id:'rule',revision:before.revision})).status(),409);assert.equal((await api('/api/railwatch/routines','post',{action:'remove',id:'rule',revision:paused.revision})).status(),200);assert.equal((await load()).planner.journeys.find(j=>j.id==='scale-0').status,'booked');

  // Installed app: only the offline page is kept on the device.
  await page.goto(url+'/');await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href','/manifest.webmanifest');assert.equal((await(await page.request.get(url+'/manifest.webmanifest')).json()).display,'standalone');
  await page.evaluate(()=>navigator.serviceWorker.ready);const cached=await page.evaluate(async()=>(await Promise.all((await caches.keys()).filter(key=>key.startsWith('railwatch-')).map(async key=>(await(await caches.open(key)).keys()).map(r=>new URL(r.url).pathname)))).flat());assert.deepEqual(cached,['/offline.html','/offline-reader.js']);
  await context.setOffline(true);await page.goto(url+'/trips');await expect(page.getByRole('heading',{name:'You’re offline',exact:true})).toBeVisible();await context.setOffline(false);
  assert.deepEqual(errors,[]);console.log('Passed: every screen at four widths in both themes, trip page, calendar, long lists and offline.');
}catch(error){await page.screenshot({path:'build/railwatch-qa/failure-screens.png'}).catch(()=>undefined);throw error;}
finally{await browser.close();}
