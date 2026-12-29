import {CATALOG,isTable,validatePlan,validateDraftAssignments,seatPositions,objectFootprint} from "./venue-model.js?v=7";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n=v=>Number(v.toFixed(4));
const rect=(x,y,w,h,fill,stroke="#52635d")=>'<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".025"/>';
const text=(x,y,label,size=.22)=>'<text x="'+n(x)+'" y="'+n(y)+'" font-size="'+n(size)+'" text-anchor="middle" fill="#243b34">'+esc(label)+'</text>';
const tag=(floorIndex,i)=>"F"+(floorIndex+1)+"-"+String(i+1).padStart(2,"0");
const dimensions=o=>o.type==="round"?"Ø "+o.w.toFixed(2)+" m":o.w.toFixed(2)+" × "+o.h.toFixed(2)+" m";
export function floorBlueprint(raw,floorId,options={}){
 const plan=validatePlan(raw),index=plan.floors.findIndex(f=>f.id===floorId),f=plan.floors[index];
 if(!f)throw Error("Floor not found.");
 // Supplier drawings deliberately omit custom object names, reference images,
 // private assignments, guest names and internal IDs. Numbered tags match CSV.
 let left=0,top=0,right=f.width,bottom=f.height;
 for(const o of f.objects){const b=objectFootprint(o);left=Math.min(left,b.x-b.ex);top=Math.min(top,b.y-b.ey);right=Math.max(right,b.x+b.ex);bottom=Math.max(bottom,b.y+b.ey);}
 const minX=left-1.5,minY=top-1.6,w=right-left+3,h=bottom-top+3.2;
 const scale=Math.max(.18,Math.min(.45,Math.max(w,h)/65));
 const title="Floor "+(index+1)+(options.revision?" · Approved revision "+options.revision:" · Working draft");
 let body=rect(minX,minY,w,h,"#ffffff","none")+rect(0,0,f.width,f.height,"#fffdf7","#38564c");
 body+='<defs><pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 H 0 V 1" fill="none" stroke="#dce4df" stroke-width=".018"/></pattern></defs><rect x="0" y="0" width="'+f.width+'" height="'+f.height+'" fill="url(#grid)"/>';
 body+=text((left+right)/2,top-1,title,scale*1.25)+text(f.width/2,-.35,f.width.toFixed(2)+" m",scale);
 body+='<g transform="translate(-.4 '+n(f.height/2)+') rotate(-90)">'+text(0,0,f.height.toFixed(2)+" m",scale)+'</g>';
 for(const [i,o] of f.objects.entries()){
  const fill=isTable(o.type)?"#e9d8bd":CATALOG[o.type].category==="Architecture"?"#b7c6bd":"#dce6e0";
  body+='<g transform="translate('+n(o.x)+' '+n(o.y)+') rotate('+n(o.angle)+')">';
  body+=["round","oval"].includes(o.type)?'<ellipse rx="'+n(o.w/2)+'" ry="'+n(o.h/2)+'" fill="'+fill+'" stroke="#52635d" stroke-width=".025"/>':rect(-o.w/2,-o.h/2,o.w,o.h,fill);
  if(o.type==="stairs")for(let j=1;j<8;j++)body+='<path d="M '+n(-o.w/2)+' '+n(-o.h/2+j*o.h/8)+' h '+n(o.w)+'" stroke="#52635d" stroke-width=".025"/>';
  if(o.type==="door")body+='<path d="M '+n(-o.w/2)+' 0 v '+n(o.w)+' a '+n(o.w)+' '+n(o.w)+' 0 0 0 '+n(o.w)+' '+n(-o.w)+'" fill="none" stroke="#52635d" stroke-width=".025" stroke-dasharray=".08 .05"/>';
  if(isTable(o.type))for(const seat of seatPositions(o)){
   body+='<g transform="translate('+n(seat.x)+' '+n(seat.y)+') rotate('+n(seat.angle)+')">'+rect(-o.chairWidth/2,-o.chairDepth/2,o.chairWidth,o.chairDepth,"#dce8dd")+text(0,.045,seat.number,Math.min(.16,o.chairWidth*.35))+'</g>';
  }
  body+=text(0,Math.min(.08,o.h/4),tag(index,i),Math.max(.085,Math.min(scale,o.w/6,o.h*.65)))+'</g>';
 }
 const sy=bottom+.65,bar=Math.min(5,Math.max(1,Math.floor(f.width/3)));
 body+='<path d="M '+n(left)+' '+n(sy)+' h '+bar+' M '+n(left)+' '+n(sy-.12)+' v .24 M '+n(left+bar)+' '+n(sy-.12)+' v .24" stroke="#243b34" stroke-width=".045"/>'+text(left+bar/2,sy+.36,bar+" m",scale);
 body+=text((left+right)/2,bottom+1.12,"Grid: 1 m · Verify dimensions on site · Not a certified architectural plan",Math.min(scale,.28));
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[minX,minY,w,h].map(n).join(" ")+'" width="'+Math.max(1,Math.round(1600*Math.min(1,w/h)))+'" height="'+Math.max(1,Math.round(1600*Math.min(1,h/w)))+'" font-family="Arial, sans-serif" role="img" aria-label="Wedding floor plan">'+body+'</svg>';
 return {svg,width:w,height:h,title,legend:f.objects.map((o,i)=>[tag(index,i),CATALOG[o.type].label,dimensions(o),o.seats.length])};
}
export function furnitureInventoryRows(raw,floorId=null){
 const plan=validatePlan(raw),groups=new Map();
 const add=(floor,type,w,h,seats,quantity)=>{const key=JSON.stringify([floor,type,w,h,seats]);if(!groups.has(key))groups.set(key,[floor,type,w,h,seats,0]);groups.get(key)[5]+=quantity;};
 plan.floors.forEach((f,i)=>{if(floorId&&f.id!==floorId)return;const floor="Floor "+(i+1);
 for(const o of f.objects){
  add(floor,CATALOG[o.type].label,o.w,o.h,o.seats.length,1);
  if(isTable(o.type)&&o.seats.length)add(floor,"Table chair",o.chairWidth,o.chairDepth,1,o.seats.length);
 }});
 return [["Floor","Item","Width / diameter (m)","Depth / length (m)","Seats per object","Quantity"],...groups.values()];
}
export function blueprintObjectRows(raw,floorId=null){
 const p=validatePlan(raw),rows=[["Floor","Plan tag","Object","Width / diameter (m)","Depth / length (m)","Center X (m)","Center Y (m)","Rotation (degrees)","Seats"]];
 p.floors.forEach((f,i)=>{if(!floorId||f.id===floorId)f.objects.forEach((o,j)=>rows.push(["Floor "+(i+1),tag(i,j),CATALOG[o.type].label,o.w,o.h,o.x,o.y,o.angle,o.seats.length]));});return rows;
}
export function privateSeatingRows(snapshot,records){
 if(!Number.isSafeInteger(snapshot?.revision)||snapshot.revision<1)throw Error("An approved layout is required.");
 const p=validatePlan(snapshot.plan),a=validateDraftAssignments(p,snapshot.assignments),occupants=new Map(a.map(a=>[a.seatId,a.guestId])),guests=new Map(records.filter(g=>!g.archived&&!g.cleared).map(g=>[g.id,g]));
 const rows=[["Approved revision","Floor","Plan tag","Table / seating object","Seat","Guest / party","RSVP (party-level)","Assignment status"]];
 p.floors.forEach((f,i)=>f.objects.forEach((o,j)=>o.seats.forEach(s=>{
  const id=occupants.get(s.id),g=guests.get(id);
  rows.push([snapshot.revision,f.name,tag(i,j),o.label,s.number,g?g.name||"Unnamed party":"",g?g.rsvp||"Pending":"",!id?"Free":!g?"Unavailable guest":g.rsvp==="No"?"Declined":"Assigned"]);
 })));
 return rows;
}
const csvCell=v=>{let s=String(v??"");if(typeof v!=="number"&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export function csvRows(rows){return "\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n")+"\r\n";}
export function downloadFile(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export function exportCsv(rows,name){downloadFile(new Blob([csvRows(rows)],{type:"text/csv;charset=utf-8"}),name);}
export async function exportBlueprintPng(drawing,name){
 const url=URL.createObjectURL(new Blob([drawing.svg],{type:"image/svg+xml;charset=utf-8"}));
 try{
  const img=new Image();img.src=url;await img.decode();
  const max=2400,ratio=drawing.width/drawing.height,c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(max*Math.min(1,ratio)));c.height=Math.max(1,Math.round(max*Math.min(1,1/ratio)));
  const ctx=c.getContext("2d");if(!ctx)throw Error("Image export unavailable.");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
  const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));if(!blob)throw Error("PNG export failed.");downloadFile(blob,name);
 }finally{URL.revokeObjectURL(url);}
}
export function printBlueprints(drawings){
 const popup=window.open("","_blank");if(!popup)throw Error("Allow pop-ups to open the print preview.");
 popup.opener=null;
 const pages=drawings.map(d=>'<section><h1>'+esc(d.title)+'</h1><p>Wedding venue setup · metric dimensions · fit to page, not a fixed print scale</p>'+d.svg+'</section><section class="legend"><h2>'+esc(d.title)+' — object schedule</h2><table><thead><tr><th>Plan tag</th><th>Object</th><th>Dimensions</th><th>Seats</th></tr></thead><tbody>'+d.legend.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join("")+'</tr>').join("")+'</tbody></table><p>Verify furniture sizes, clearances and emergency access with the venue before setup.</p></section>').join("");
 popup.document.open();popup.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Wedding venue blueprint</title><style>@page{size:A4 landscape;margin:12mm}body{font:14px Arial,sans-serif;color:#243b34;margin:16px}h1,h2{margin:0 0 5px}p{margin:5px 0 10px}svg{width:100%;height:155mm;display:block}section{break-after:page}section:last-child{break-after:auto}table{border-collapse:collapse;width:100%}th,td{border:1px solid #b4c1ba;padding:6px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}@media print{button{display:none}body{margin:0}}</style></head><body><button type="button" id="print">Print / Save as PDF</button>'+pages+'</body></html>');popup.document.close();
 popup.document.getElementById("print").addEventListener("click",()=>popup.print());
}
