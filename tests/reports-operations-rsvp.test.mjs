import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const planner=read("assets/planner.js"),backend=read("functions/index.js");
const active=rows=>(rows||[]).filter(x=>!x.archived),num=x=>Number.isFinite(Number(x))?Number(x):0;
const body=planner.slice(planner.indexOf("function csvCell"),planner.indexOf("function renderReports"));
const {csvCell,csvDocument,reportRows,allowedReports}=new Function("active","num",body+"\nreturn {csvCell,csvDocument,reportRows,allowedReports};")(active,num);
test("CSV reports quote user-entered strings and prevent spreadsheet formulas",()=>{
 assert.equal(csvCell('a,"b"'),'"a,""b"""');
 assert.equal(csvCell("=1+1"),'"\'=1+1"');
 assert.equal(csvCell("  +123"),'"\'  +123"');
 assert.equal(csvCell(-5),'"-5"');
 assert.ok(csvDocument([["Name"],["Angela"]]).startsWith("\uFEFF"));
});
test("guest reports omit bearer codes and contacts; catering includes confirmed parties only",()=>{
 const data={guests:[{name:"Family",seats:4,confirmed:2,rsvp:"Yes",table:"A",dietary:"Vegetarian",contact:"private",code:"SECRET"},{name:"Pending",seats:3,rsvp:"Pending"},{name:"Archived",archived:true}]};
 const guests=csvDocument(reportRows(data,"guests")),catering=reportRows(data,"catering");
 assert.doesNotMatch(guests,/SECRET|private|Archived/);assert.equal(catering.length,2);
 assert.deepEqual(catering[1],["Family","A",2,"Vegetarian"]);
 assert.ok(!allowedReports("coordinator").includes("contributions"));
 assert.ok(!allowedReports("finance").includes("catering"));
});
test("day dashboard sorts activities and tracks booked supplier arrivals",()=>{
 const body=planner.slice(planner.indexOf("function dayOperations"),planner.indexOf("function renderOperations"));
 const operations=new Function("active",body+"\nreturn dayOperations;")(active);
 const o=operations({timeline:[{time:"12:00",status:"Confirmed",title:"Reception"},{time:"10:00",status:"Done"},{time:"11:00",status:"In progress",title:"Ceremony"}],vendors:[{status:"Booked",arrivalStatus:"On site"},{status:"Booked",arrivalStatus:"Delayed"},{status:"Quoted",arrivalStatus:"On site"}]});
 assert.equal(o.next.title,"Ceremony");assert.equal(o.done,1);assert.equal(o.arrived,1);assert.equal(o.delayed,1);assert.equal(o.suppliers.length,2);
});
test("RSVP deadline is inclusive through midnight in Philippine time",()=>{
 const body=backend.slice(backend.indexOf("function rsvpDeadlinePassed"),backend.indexOf("exports.respondToInvitation"));
 const passed=new Function(body+"\nreturn rsvpDeadlinePassed;")();
 assert.equal(passed("2027-01-10",Date.parse("2027-01-10T15:59:59Z")),false);
 assert.equal(passed("2027-01-10",Date.parse("2027-01-10T16:00:00Z")),true);
 assert.equal(passed("",Date.parse("2027-01-10T16:00:00Z")),false);
 const response=backend.slice(backend.indexOf("exports.respondToInvitation"));
 assert.match(response,/rsvpDeadlinePassed\(details\.get\("rsvpDeadline"\)\)/);
 assert.ok(response.indexOf("rsvpDeadlinePassed")<response.indexOf("tx.update(invitationRef"));
});
test("public RSVP deadline and tentative labels are projected, not organizer data",()=>{
 const store=read("assets/planner-firestore.js"),publicJs=read("assets/public-wedding.js"),rules=read("firestore.rules");
 assert.match(store,/dateTentative:settings\?\.dateConfirmed!==true/);
 assert.match(store,/venueTentative:settings\?\.venueConfirmed!==true/);
 assert.match(publicJs,/rsvpDeadline:validDate\(data\.rsvpDeadline\)/);
 assert.match(rules,/request\.resource\.data\.rsvpDeadline is string/);
 assert.match(read("guest-details.html"),/id="guest-details-rsvp-form" hidden/);
});
