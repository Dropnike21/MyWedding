// Owner-only review controls; the callable independently validates all data.
export function mountVenueApproval(host,options){
 host.innerHTML='<section class="planner-card venue-approval"><h3>Review and approve seating</h3><p>Review the saved draft against current guest reservations. Approval retains the previous approved version. Legacy tables, reporting and day-of operations are not changed by this step.</p><button type="button" class="button outlined" data-approval-review>Review saved draft</button> <button type="button" class="button primary" data-approval-publish disabled>Approve reviewed layout</button><p data-approval-status role="status" aria-live="polite"></p><div data-approval-results></div></section>';
 const q=s=>host.querySelector(s),reviewButton=q("[data-approval-review]"),publishButton=q("[data-approval-publish]"),status=q("[data-approval-status]"),results=q("[data-approval-results]");
 let review=null,busy=false;
 function refresh(){
  const revision=options.getSavedRevision();
  if(review&&review.draftRevision!==revision&&!busy){review=null;results.replaceChildren();status.textContent="Draft changed. Save and review again.";}
  reviewButton.disabled=busy||!revision;
  publishButton.disabled=busy||!revision||!review?.canPublish;
  if(!revision&&!busy)status.textContent="Save the working draft and finish pending guest edits before reviewing.";
 }
 function paintReview(value){
  results.replaceChildren();
  const p=document.createElement("p");p.textContent="Draft "+value.draftRevision+" · Approved revision "+value.approvedRevision+" · "+value.summary.assigned+" / "+value.summary.capacity+" seats assigned · "+value.summary.confirmed+" confirmed · "+value.blockCount+" blocking issues · "+value.warningCount+" advisories";results.append(p);
  if(value.issues.length){const list=document.createElement("ul");for(const item of value.issues){const li=document.createElement("li");li.textContent=(item.severity==="block"?"Resolve: ":"Review: ")+item.name+" — "+item.message;list.append(li);}results.append(list);}
  if(value.blockCount+value.warningCount>value.issues.length){const p=document.createElement("p");p.textContent="Only the first 100 issues are shown. Review again after resolving these.";results.append(p);}
 }
 reviewButton.addEventListener("click",async()=>{
  const revision=options.getSavedRevision();if(busy||!revision)return;
  busy=true;review=null;results.replaceChildren();refresh();status.textContent="Reviewing saved layout and current guest records…";
  try{const value=await options.run({action:"preview",draftRevision:revision});if(!host.isConnected)return;
   if(value.draftRevision!==options.getSavedRevision())throw Error("The draft changed during review.");
   review=value;paintReview(value);status.textContent=value.canPublish?"Review complete. Confirm approval when ready.":"Resolve the blocking issues in the working draft.";
  }catch(error){status.textContent=error.message||"Review unavailable.";review=null;}
  finally{busy=false;refresh();}
 });
 publishButton.addEventListener("click",async()=>{
  const revision=options.getSavedRevision();if(busy||!revision||!review?.canPublish||review.draftRevision!==revision)return;
  if(!confirm("Approve saved draft "+revision+" with "+review.warningCount+" advisory issue(s)? The previous approved snapshot is retained. Existing legacy table records are not overwritten."))return;
  const token=review.token;busy=true;refresh();status.textContent="Validating and approving seating…";
  try{const result=await options.run({action:"publish",draftRevision:revision,reviewToken:token,confirmed:true});review=null;results.replaceChildren();status.textContent="Approved seating revision "+result.revision+" saved. Working draft and legacy table records are unchanged.";}
  catch(error){review=null;results.replaceChildren();status.textContent=(error.message||"Approval failed.")+" Review again before retrying.";}
  finally{busy=false;refresh();}
 });
 refresh();return {refresh};
}
