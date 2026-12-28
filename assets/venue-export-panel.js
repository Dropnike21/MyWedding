import {floorBlueprint,furnitureInventoryRows,blueprintObjectRows,privateSeatingRows,downloadFile,exportCsv,exportBlueprintPng,printBlueprints} from "./venue-exports.js?v=1";
export function mountVenueExports(host,options){
 host.innerHTML='<section class="venue-export-panel"><h3>Print &amp; export venue</h3><p data-export-source></p><p>Supplier files use numbered object tags, without guest names, custom labels or tracing images. PDF uses your browser’s print dialog. Drawings are fit to page, not a fixed print scale.</p><label>Floor <select data-export-floor></select></label><div class="venue-export-buttons"><button type="button" data-venue-export="print">Print / PDF selected floor</button><button type="button" data-venue-export="print-all">Print / PDF all floors</button><button type="button" data-venue-export="svg">Download SVG</button><button type="button" data-venue-export="png">Download PNG</button><button type="button" data-venue-export="inventory">Furniture inventory CSV · all floors</button><button type="button" data-venue-export="objects">Object dimensions CSV · all floors</button><button type="button" data-venue-export="seating" hidden>Private seat assignments CSV</button></div><p data-export-feedback role="status" aria-live="polite"></p></section>';
 if(!document.querySelector("link[data-venue-editor]")){const style=document.createElement("link");style.rel="stylesheet";style.href=new URL("./venue-editor.css?v=10",import.meta.url).href;style.dataset.venueEditor="true";document.head.append(style);}
 const q=s=>host.querySelector(s),picker=q("[data-export-floor]"),feedback=q("[data-export-feedback]");
 let busy=false;
 function refresh(){
  const source=options.getSource(),old=picker.value;
  picker.replaceChildren(...(source?.plan?.floors||[]).map((f,i)=>{const o=document.createElement("option");o.value=f.id;o.textContent="Floor "+(i+1)+" — "+f.name;return o;}));
  if([...picker.options].some(o=>o.value===old))picker.value=old;
  else if(source?.floorId&&[...picker.options].some(o=>o.value===source.floorId))picker.value=source.floorId;
  q("[data-export-source]").textContent=source?.revision?"Approved seating revision "+source.revision:"Working draft — not approved";
  if(!source?.plan)q("[data-export-source]").textContent="No venue layout available.";
  for(const b of host.querySelectorAll("[data-venue-export]"))b.disabled=busy||!source?.plan;
  q('[data-venue-export="seating"]').hidden=!source?.revision||!options.getGuests;
 }
 host.addEventListener("click",async e=>{
  const button=e.target.closest("[data-venue-export]");if(!button||busy)return;
  const source=options.getSource();if(!source?.plan)return;
  const kind=button.dataset.venueExport,plan=source.plan,index=plan.floors.findIndex(f=>f.id===picker.value);
  if(index<0)return;
  const prefix=source.revision?"wedding-approved-r"+source.revision:"wedding-working-draft",name=prefix+"-floor-"+(index+1),settings={revision:source.revision};
  busy=true;refresh();feedback.textContent="";
  try{
   if(kind==="print")printBlueprints([floorBlueprint(plan,plan.floors[index].id,settings)]);
   else if(kind==="print-all")printBlueprints(plan.floors.map(f=>floorBlueprint(plan,f.id,settings)));
   else if(kind==="svg")downloadFile(new Blob([floorBlueprint(plan,plan.floors[index].id,settings).svg],{type:"image/svg+xml;charset=utf-8"}),name+".svg");
   else if(kind==="png")await exportBlueprintPng(floorBlueprint(plan,plan.floors[index].id,settings),name+".png");
   else if(kind==="inventory")exportCsv(furnitureInventoryRows(plan),prefix+"-inventory.csv");
   else if(kind==="objects")exportCsv(blueprintObjectRows(plan),prefix+"-object-schedule.csv");
   else if(kind==="seating"&&source.revision&&options.getGuests){if(!confirm("Export private guest seat assignments? Share only with authorized coordinators."))return;exportCsv(privateSeatingRows(source,options.getGuests()),prefix+"-private-seating.csv");}
   feedback.textContent=kind.startsWith("print")?"Print preview opened. Select Print / Save as PDF.":"Export prepared.";
  }catch(error){feedback.textContent=error.message||"Export failed.";}
  finally{busy=false;if(host.isConnected)refresh();}
 });
 refresh();return {refresh};
}
