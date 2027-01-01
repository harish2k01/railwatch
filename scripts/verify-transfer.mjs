import {chromium} from '@playwright/test';
import {expect} from './browser-expect.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';

// Trip checklists, a second ticket, IRCTC's rules, and Export and Restore, as a person uses them.
const url=process.env.E2E_URL??'http://127.0.0.1:3102';
assert.equal(process.env.RUN_E2E,'1');
assert.ok(['localhost','127.0.0.1'].includes(new URL(url).hostname)&&new URL(process.env.DATABASE_URL).pathname.endsWith('_test'));
const sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();await sql.query('TRUNCATE "RailWorkspace", "RailJourney", "RailFile", "RailJob", "RailNotification", "RailReminderPause", "RailPush", "RailTelegram", "RailGoogle", "AppSettings", "RateLimitBucket"');await sql.end();
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL??(process.env.CI?undefined:'chrome'),headless:true});
const context=await browser.newContext({acceptDownloads:true,viewport:{width:1280,height:900}});
const page=await context.newPage();page.setDefaultTimeout(30000);
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const api=async(path,method='get',data)=>context.request[method](url+path,{headers:{Origin:url},data});
const load=async()=>(await(await api('/api/railwatch/workspace')).json()).data;
const ahead=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const trip=(id,status,n,over={})=>({id,from:'MDU',to:'MS',date:ahead(n),departure:'20:00',train:'',pnr:'',travelClass:'3A',windowDays:60,originOffset:0,status,notes:'',...over});
const shot=name=>page.screenshot({path:`build/railwatch-qa/transfer-${name}.png`,animations:'disabled'});
const wide=async()=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
try{
  const sheet=await context.newPage();await sheet.setContent('<h1>RailWatch test ticket</h1>');const bytes=await sheet.pdf({format:'A4'});await sheet.close();
  assert.equal((await context.request.put(url+'/api/railwatch/files/first-pdf',{headers:{Origin:url,'Content-Type':'application/pdf','x-file-name':'first.pdf'},data:bytes})).status(),200);
  const state=await load();
  state.planner.journeys=[trip('two','booked',20,{pnr:'1234567890',ticketStatus:'CNF',attachments:[{id:'first-pdf',name:'first.pdf',type:'application/pdf',size:bytes.length,createdAt:new Date().toISOString()}],otherTickets:[{id:'wl',status:'cancellation_needed',pnr:'1234567891',travelClass:'SL',ticketStatus:'WL',currentStatus:'WL 12',files:['first-pdf']}]}),trip('later','needs_booking',90)];
  assert.equal((await api('/api/railwatch/workspace','put',state)).status(),200);

  for(const width of [1280,390]){
    await page.setViewportSize({width,height:width===390?844:900});
    await page.goto(url+'/');await expect(page.getByText('Second ticket still to cancel').first()).toBeVisible();await wide();await shot(`today-${width}`);
    await page.goto(url+'/journeys?journey=two');
    const other=page.getByRole('region',{name:/Other Ticket/});await expect(other).toContainText('PNR 1234567891');await expect(other).toContainText('Still to cancel');
    const pack=page.getByRole('region',{name:'Before you go'});await expect(pack).toContainText('Every Trip');await pack.scrollIntoViewIfNeeded();await wide();await shot(`trip-${width}`);
  }
  await page.setViewportSize({width:1280,height:900});
  const pack=page.getByRole('region',{name:'Before you go'}),options=pack.getByRole('button',{name:'Checklist options'});
  // Skip it for this trip, and bring it back.
  await options.click();await page.getByRole('menuitem',{name:'Skip for this trip'}).click();await expect(pack).toContainText('Skipped for this trip');
  await expect.poll(async()=>(await load()).planner.journeys.find(j=>j.id==='two').checkOff).toBe(true);
  await options.click();await page.getByRole('menuitem',{name:'Use a checklist'}).click();await expect(pack).toContainText('Every Trip');
  await expect.poll(async()=>(await load()).planner.journeys.find(j=>j.id==='two').checkOff??null).toBe(null);
  // Make a list for this route from the trip itself.
  await options.click();await page.getByRole('menuitem',{name:'Edit my lists'}).click();
  const lists=page.getByRole('dialog',{name:'My Checklists'});await lists.getByRole('button',{name:'Add a List For This Route'}).click();
  await lists.getByLabel('Items, one per line').last().fill('House keys\nLunch box');await shot('lists');await lists.getByRole('button',{name:'Save Checklists'}).click();
  await expect(page.getByRole('region',{name:'Before you go'})).toContainText('House keys');
  await page.getByRole('region',{name:'Before you go'}).getByRole('button',{name:'Leave out MDU → MS for this trip'}).click();
  await expect(page.getByRole('region',{name:'Before you go'})).not.toContainText('House keys');
  await expect.poll(async()=>(await load()).planner.journeys.find(j=>j.id==='two').checkListsSkipped?.length).toBe(1);
  // The second ticket, once cancelled, stops asking.
  await page.getByRole('button',{name:'I’ve Cancelled It'}).click();await expect(page.getByRole('region',{name:/Other Ticket/})).toContainText('Cancelled');
  await expect.poll(async()=>(await load()).planner.journeys.find(j=>j.id==='two').otherTickets[0].status).toBe('cancelled');

  // IRCTC changes its opening time: every booking date follows.
  await page.goto(url+'/settings/workspace');
  await page.getByLabel('Opens at (IST)',{exact:true}).fill('09:00');await page.getByLabel('Non-AC opens at (IST)').fill('11:30');await shot('rules');
  await page.getByRole('button',{name:'Save booking rules'}).click();await expect(page.getByText(/saved\.$/).first()).toBeVisible();
  assert.equal((await load()).planner.journeys.find(j=>j.id==='later').bookingRules.opensAt,'09:00');
  await page.goto(url+'/journeys');await page.getByRole('button',{name:'New journey',exact:true}).click();await page.getByLabel('Travel date').fill(ahead(100));await expect(page.getByRole('dialog')).toContainText('9:00 AM IST');await expect(page.getByRole('dialog')).toContainText(/Normal|Tatkal/);

  // Export, lose everything, restore.
  const before=(await load()).planner;
  await page.goto(url+'/settings#settings-devices');
  const exporting=page.waitForEvent('download');await page.getByRole('button',{name:'Export',exact:true}).first().click();
  const download=await exporting;assert.match(download.suggestedFilename(),/^railwatch-\d{4}-\d{2}-\d{2}\.json$/);
  const path='build/railwatch-qa/transfer.json';await download.saveAs(path);
  const file=JSON.parse(await readFile(path,'utf8'));assert.equal(file.journeys.length,2);assert.equal(file.attachmentFiles.length,1);assert.equal(file.settings.telegramChatId,'');
  const empty=await load();empty.planner.journeys=[trip('mine','needs_booking',30)];empty.planner.checklists=undefined;assert.equal((await api('/api/railwatch/workspace','put',empty)).status(),200);
  assert.equal((await api('/api/settings','patch',{bookingWindowDays:45,bookingOpensAt:'08:00'})).status(),200);
  await page.goto(url+'/settings#settings-devices');const choose=page.locator('input[type=file][accept*=json]').first();
  await writeFile('build/railwatch-qa/not-ours.json','{"hello":1}');await choose.setInputFiles('build/railwatch-qa/not-ours.json');await expect(page.getByText(/isn’t a RailWatch file/).first()).toBeVisible();
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:width===390?844:900});await page.goto(url+'/');await page.goto(url+'/settings#settings-devices');await page.locator('input[type=file][accept*=json]').first().setInputFiles(path);
    const dialog=page.getByRole('dialog',{name:'Restore From This File?'});await expect(dialog.getByRole('row',{name:/^Trips/})).toContainText('12');await wide();await shot(`restore-${width}`);
    if(width===390){await dialog.getByRole('button',{name:'Cancel'}).click();assert.deepEqual((await load()).planner.journeys.map(j=>j.id),['mine']);continue;}
    const first=page.waitForEvent('download');await dialog.getByRole('button',{name:'Export What’s Here First'}).click();await first;
    await dialog.getByRole('button',{name:'Replace',exact:true}).click();await expect(dialog).toHaveCount(0);
  }
  const after=(await load()).planner,byId=p=>Object.fromEntries(p.journeys.map(j=>[j.id,j]));
  assert.deepEqual(byId(after),byId(before));assert.deepEqual(after.checklists,before.checklists);assert.equal(after.settings.bookingWindowDays,60);assert.equal(after.settings.bookingRules.opensAt,'09:00');
  assert.equal((await context.request.get(url+'/api/railwatch/files/first-pdf')).status(),200);
  assert.deepEqual(errors,[]);console.log('Checklists, second ticket, booking rules, export and restore verified');
}catch(error){await page.screenshot({path:'build/railwatch-qa/failure-transfer.png'}).catch(()=>undefined);throw error;}
finally{await browser.close();}
