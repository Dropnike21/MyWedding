import {getWeddingClient,enableAppCheck} from "./firebase-services.js?v=20261119-guestdetails1";
import {getFirestore,doc,getDoc,onSnapshot,setDoc,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

export const MEDIA_SLOTS=Object.freeze({
 heroDesktop:["Home hero · desktop","hero-desktop.webp"],heroMobile:["Home hero · mobile","hero-mobile.webp"],
 storyCasual:["Our story · first photograph","our-story-casual.webp"],storyFormal:["Our story · second photograph","our-story-formal.webp"],
 gallery1:["Gallery · first photograph","gallery-formal.webp"],gallery2:["Gallery · second photograph","gallery-casual.webp"],
 gallery3:["Gallery · third photograph","gallery-editorial.webp"],gallery4:["Gallery · fourth photograph","gallery-romance.webp"],
 invitationCover:["Invitation cover","invitation-cover.webp"],guideCover:["Guest guide cover","guest-details.webp"],
 attire1:["Attire reference · first example",""],attire2:["Attire reference · second example",""],
 palette:["Guest attire color palette",""]
});
export const HOME_SLOTS=["heroDesktop","heroMobile","storyCasual","storyFormal","gallery1","gallery2","gallery3","gallery4","invitationCover"];
export const GUIDE_SLOTS=["guideCover","attire1","attire2","palette"];
export const ALL_MEDIA_SLOTS=[...HOME_SLOTS,...GUIDE_SLOTS];
const MEDIA_GROUPS=[
 ["Homepage",["heroDesktop","heroMobile"]],
 ["Our story",["storyCasual","storyFormal"]],
 ["Gallery",["gallery1","gallery2","gallery3","gallery4"]],
 ["Invitations",["invitationCover","guideCover"]],
 ["Guest attire",["attire1","attire2","palette"]]
];
const MEDIA_LOCATIONS={
 heroDesktop:"Homepage banner on computers",heroMobile:"Homepage banner on phones",
 storyCasual:"Our story · first image",storyFormal:"Our story · second image",
 gallery1:"Gallery · position 1",gallery2:"Gallery · position 2",gallery3:"Gallery · position 3",gallery4:"Gallery · position 4",
 invitationCover:"First page of every guest invitation",guideCover:"Top of wedding details & RSVP",
 attire1:"Guest guide · outfit example 1",attire2:"Guest guide · outfit example 2",palette:"Guest guide · recommended clothing colors"
};
const ASSETS=[...new Set(Object.values(MEDIA_SLOTS).map(x=>x[1]).filter(Boolean))];
const MAX_SRC=180000;
const assetPath=name=>"assets/photos/"+name;
const defaultSrc=slot=>MEDIA_SLOTS[slot]?.[1]?assetPath(MEDIA_SLOTS[slot][1]):"";
export function validSource(src){
 return typeof src==="string"&&src.length<=MAX_SRC&&(src===""||ASSETS.some(name=>src===assetPath(name))||/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src));
}
export function paletteColors(raw){
 const values=String(raw||"").split(",").map(v=>v.trim()).filter(Boolean);
 if(values.length>8||values.some(v=>!/^#[0-9a-fA-F]{6}$/.test(v)))throw Error("Enter up to eight six-digit HEX colors, separated by commas (for example #AABBCC).");
 return values.map(x=>x.toUpperCase());
}
export function normalizeMedia(slot,data={}){
 if(!Object.hasOwn(MEDIA_SLOTS,slot))return null;
 let colors=[];try{colors=paletteColors(data.colors)}catch{}
 return {src:slot==="palette"?"":validSource(data.src)&&data.src?data.src:defaultSrc(slot),caption:String(data.caption||"").slice(0,180),colors:slot==="palette"?colors:[]};
}
const database=()=>{enableAppCheck();return getFirestore(getWeddingClient().app)};
const reference=(db,slot)=>doc(db,"publicWeddingMedia",slot);
function putImage(el,src){
 if(el.tagName==="SOURCE"){if(src)el.srcset=src;else el.removeAttribute("srcset");return;}
 if(src&&el.getAttribute("src")!==src){el.src=src;}
 el.hidden=!src;
 const card=el.closest("[data-optional-media]");if(card)card.hidden=!src;
}
export const paletteNames=Object.freeze({"#F6C6C6":"Blush Pink","#D2E1C0":"Sage Green","#D8C4E9":"Lavender","#F4BB9D":"Peach","#FDF7BD":"Butter Yellow","#D0F0FD":"Powder Blue"});
function applySlot(slot,data){
 const media=normalizeMedia(slot,data);if(!media)return;
 for(const el of document.querySelectorAll('[data-media-slot="'+slot+'"]')){
  if(slot==="palette"){
   el.replaceChildren();
   for(const color of media.colors){const swatch=document.createElement("div");swatch.className="wedding-swatch";const sample=document.createElement("span");sample.style.backgroundColor=color;const label=document.createElement("small");label.textContent=paletteNames[color]||color;swatch.title=color;swatch.append(sample,label);el.append(swatch);}
   const section=el.closest("[data-optional-media]");if(section)section.hidden=!media.colors.length;
  }else{
   putImage(el,media.src);
   if(el.tagName==="IMG"&&media.caption)el.alt=media.caption;
  }
 }
 for(const caption of document.querySelectorAll('[data-media-caption="'+slot+'"]')){
  caption.textContent=media.caption;caption.hidden=!media.caption;
 }
 const visual=document.getElementById("guest-visual-guide");
 if(visual){visual.hidden=![...visual.querySelectorAll("[data-optional-media]")].some(x=>!x.hidden);const empty=document.getElementById("guest-guide-empty"),grid=document.getElementById("guest-guide-grid");if(empty&&grid)empty.hidden=!visual.hidden||Boolean(grid.children.length);}
}
const subscriptions=new Map();
export function startMedia(slots){
 let db;try{db=database()}catch{return;}
 for(const slot of slots){
  if(!Object.hasOwn(MEDIA_SLOTS,slot)||subscriptions.has(slot))continue;
  const stop=onSnapshot(reference(db,slot),snap=>applySlot(slot,snap.exists()?snap.data():{}),()=>applySlot(slot,{}));
  subscriptions.set(slot,stop);
 }
}
export async function compressImage(file){
 if(!file||!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>20*1024*1024)throw Error("Choose a JPEG, PNG or WebP file under 20 MB.");
 const image=await createImageBitmap(file);
 try{
  const canvas=document.createElement("canvas");
  let longest=1600;
  for(let attempt=0;attempt<10;attempt++){
   const scale=Math.min(1,longest/Math.max(image.width,image.height));
   canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
   const ctx=canvas.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const src=canvas.toDataURL("image/jpeg",Math.max(.48,.84-attempt*.06));
   if(validSource(src))return src;
   longest=Math.round(longest*.82);
  }
  throw Error("This image could not be compressed. Choose a smaller image.");
 }finally{image.close();}
}
function node(tag,label="",attrs={}){
 const el=document.createElement(tag);if(label)el.textContent=label;
 for(const [key,value] of Object.entries(attrs)){if(key==="class")el.className=value;else el.setAttribute(key,value);}
 return el;
}
function field(label,input){const el=node("label",label,{class:"wedding-media-field"});el.append(input);return el;}
// Coalesce only in-flight reads; never claim a cached draft was published.
const mediaReads=new Map();
function readMedia(db,slot){
 if(!mediaReads.has(slot)){
  const pending=getDoc(reference(db,slot)).then(snap=>normalizeMedia(slot,snap.data())).finally(()=>mediaReads.delete(slot));
  mediaReads.set(slot,pending);
 }
 return mediaReads.get(slot);
}
export async function mountMediaEditor(container,slots=ALL_MEDIA_SLOTS){
 if(!container)return;
 const db=database();let currentSlot=slots[0],currentSource="",generation=0,busy=false,dirty=false,preparing=false,refreshing=false;
 const records=new Map(),cards=new Map(),errors=new Set();
 const grid=node("div","",{class:"media-manager-groups"});
 const overviewStatus=node("p","Checking current images…",{class:"media-overview-status",role:"status","aria-live":"polite"});
 const refresh=node("button","Refresh images",{type:"button",class:"button outlined"});
 const heading=node("div","",{class:"media-manager-heading"});
 heading.append(node("div","",{class:"media-manager-title"}),refresh);
 heading.firstChild.append(node("h3","Website images"),node("p","See where each image appears. Select a card to edit it."));
 const editor=node("section","",{class:"media-selected-editor"});
 const editorTitle=node("h4","Edit selected placement");
 const editLocation=node("p","",{class:"media-edit-location"});
 const library=node("details","",{class:"media-library"});
 const libraryGrid=node("div","",{class:"media-library-grid"});
 library.append(node("summary","Browse existing photos"),libraryGrid);
 const draftReuse=node("p","",{class:"media-card-reuse","aria-live":"polite"});
 function reused(slot,src){return src?[...records].filter(([key,value])=>key!==slot&&value.src===src).map(([key])=>MEDIA_SLOTS[key][0]):[];}
 function updateGrid(){
  for(const [slot,card] of cards){
   const data=records.get(slot);
   card.button.classList.toggle("is-selected",slot===currentSlot);
   card.button.setAttribute("aria-pressed",String(slot===currentSlot));
   card.button.disabled=busy||preparing||refreshing||!data||errors.has(slot);
   card.button.classList.toggle("media-card-loading",!data&&!errors.has(slot));
   card.image.hidden=true;card.placeholder.hidden=true;card.colors.hidden=true;
   if(!data){card.placeholder.hidden=false;card.placeholder.textContent=errors.has(slot)?"Unavailable — refresh to retry":"Checking image…";}
   else if(slot==="palette"){
    card.colors.replaceChildren();
    for(const color of data.colors){const swatch=node("span",color);swatch.style.backgroundColor=color;card.colors.append(swatch);}
    card.colors.hidden=!data.colors.length;card.placeholder.hidden=Boolean(data.colors.length);card.placeholder.textContent="No colors yet";
   }else if(data.src){if(card.image.getAttribute("src")!==data.src)card.image.src=data.src;card.image.hidden=false;}
   else{card.placeholder.hidden=false;card.placeholder.textContent="No image yet";}
   if(data&&errors.has(slot)){card.placeholder.hidden=false;card.image.hidden=true;card.colors.hidden=true;card.placeholder.textContent="Could not confirm current image — refresh to retry";}
   const matches=reused(slot,errors.has(slot)?"":data?.src);
   card.badge.hidden=!matches.length;card.badge.textContent=matches.length?"Also used in "+matches.join(", "):"";
   card.action.textContent=slot==="palette"?"Edit colors":data?.src?"Change image":"Add image";
  }
  const matches=reused(currentSlot,currentSource);
  draftReuse.hidden=!matches.length;draftReuse.textContent=matches.length?"Also used in "+matches.join(", ")+". Reuse is allowed.":"";
 }
 function updateLibrary(){
  if(!library.open)return;
  libraryGrid.replaceChildren();
  for(const src of new Set([...ASSETS.map(assetPath),...[...records.values()].map(value=>value.src).filter(Boolean)])){
   const tile=node("button","",{type:"button",class:"media-library-tile","aria-label":"Select "+(src.startsWith("assets/")?src.split("/").pop().replace(".webp","").replaceAll("-"," "):"published photo")});
   tile.disabled=busy||preparing||refreshing;
   const image=node("img","",{src,alt:"",loading:"lazy",decoding:"async"});
   const used=[...records].filter(([,value])=>value.src===src).map(([key])=>MEDIA_SLOTS[key][0]);
   tile.append(image,node("small",used.length?"Used: "+used.join(", "):"Not used on website"));
   tile.addEventListener("click",()=>{if(busy||preparing||refreshing)return;currentSource=src;asset.value="keep";upload.value="";dirty=true;refreshPreview();status.textContent="Ready to publish.";});
   libraryGrid.append(tile);
  }
 }
 library.addEventListener("toggle",updateLibrary);
 for(const [group,keys] of MEDIA_GROUPS){
  const selected=keys.filter(slot=>slots.includes(slot));if(!selected.length)continue;
  const section=node("section","",{class:"media-manager-group"}),row=node("div","",{class:"media-manager-grid"});
  section.append(node("h4",group),row);grid.append(section);
  for(const slot of selected){
   const button=node("button","",{type:"button",class:"media-manager-card","data-editor-slot":slot,"aria-label":"Edit "+MEDIA_SLOTS[slot][0]});
   const visual=node("div","",{class:"media-card-visual"});
   const image=node("img","",{alt:MEDIA_SLOTS[slot][0],loading:"lazy",decoding:"async"});
   const placeholder=node("span","Checking image…",{class:"media-card-empty"});
   const colors=node("div","",{class:"wedding-palette-grid"});
   const badge=node("span","",{class:"media-card-reuse"});
   const action=node("span","Change image",{class:"media-card-action"});
   visual.append(image,placeholder,colors);
   const info=node("div","",{class:"media-card-info"});
   info.append(node("strong",MEDIA_SLOTS[slot][0]),node("small",MEDIA_LOCATIONS[slot]),badge,action);
   button.append(visual,info);row.append(button);cards.set(slot,{button,image,placeholder,colors,badge,action});
   button.addEventListener("click",()=>{
    if(busy||preparing||refreshing)return;
    if(slot!==currentSlot&&dirty&&!confirm("Discard unsaved image changes?"))return;
    if(slot!==currentSlot){picker.value=slot;load();}
    editor.scrollIntoView({block:"nearest",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
   });
  }
 }

 const picker=node("select","",{"aria-label":"Image placement"});
 for(const slot of slots){const option=node("option",MEDIA_SLOTS[slot][0],{value:slot});picker.append(option);}
 picker.hidden=true;
 const asset=node("select","",{"aria-label":"Choose existing photo"});
 asset.append(node("option","Keep current / uploaded image",{value:"keep"}),node("option","Restore default / remove reference",{value:"default"}));
 for(const name of ASSETS)asset.append(node("option",name.replace(".webp","").replaceAll("-"," "),{value:assetPath(name)}));
 const upload=node("input","",{type:"file",accept:"image/jpeg,image/png,image/webp"});
 const caption=node("input","",{type:"text",maxlength:"180",placeholder:"Optional caption / image description"});
 const palette=node("input","",{type:"text",placeholder:"#C8B8A6, #A7B5C7, #E7D6CF","aria-label":"Wedding palette HEX colors"});
 const colorPicker=node("input","",{type:"color",value:"#A7B5C7","aria-label":"Choose color"});
 const addColor=node("button","Add color",{type:"button",class:"button outlined"});
 const clearColors=node("button","Clear palette",{type:"button",class:"button outlined"});
 const colorTools=node("div","",{class:"wedding-color-tools"});colorTools.append(colorPicker,addColor,clearColors);
 const preview=node("img","",{class:"wedding-media-preview",alt:"Selected image preview"});
 const swatches=node("div","",{class:"wedding-palette-grid"});
 const save=node("button","Publish visual",{type:"button",class:"button primary"});
 const status=node("p","Choose a placement to edit.",{role:"status","aria-live":"polite"});
 const assetField=field("Photo library",asset),uploadField=field("Upload a new image",upload),paletteField=field("HEX colors (up to eight, comma separated)",palette);
 const captionField=field("Optional caption",caption);
 editor.append(editorTitle,editLocation,picker,preview,swatches,draftReuse,uploadField,library,assetField,paletteField,colorTools,captionField,save,status);
 container.replaceChildren(heading,node("p","Published images are public. Reuse a photo intentionally or choose a different one."),overviewStatus,grid,editor);
 updateGrid();
 const refreshPreview=()=>{preview.hidden=!currentSource||currentSlot==="palette";if(currentSource&&preview.getAttribute("src")!==currentSource)preview.src=currentSource;swatches.replaceChildren();if(currentSlot==="palette"){try{for(const color of paletteColors(palette.value)){const swatch=node("span",color);swatch.style.backgroundColor=color;swatch.style.color="#111";swatch.style.textShadow="0 0 3px white";swatches.append(swatch)}}catch{}}updateGrid();};
 async function load(){
  const token=++generation;currentSlot=picker.value;currentSource="";dirty=false;
  editorTitle.textContent="Edit · "+MEDIA_SLOTS[currentSlot][0];editLocation.textContent=MEDIA_LOCATIONS[currentSlot];
  asset.value="keep";upload.value="";caption.value="";palette.value="";library.open=false;
  asset.disabled=true;upload.disabled=true;caption.disabled=true;palette.disabled=true;colorPicker.disabled=true;addColor.disabled=true;clearColors.disabled=true;const isPalette=currentSlot==="palette";assetField.hidden=isPalette;uploadField.hidden=isPalette;paletteField.hidden=!isPalette;colorTools.hidden=!isPalette;library.hidden=isPalette;captionField.hidden=isPalette;save.disabled=true;status.textContent="Loading visual…";refreshPreview();
  try{const data=(!errors.has(currentSlot)&&records.get(currentSlot))||await readMedia(db,currentSlot);if(token!==generation)return;records.set(currentSlot,data);errors.delete(currentSlot);currentSource=data.src;caption.value=data.caption;palette.value=data.colors.join(", ");status.textContent="Ready. Changes are published only when you click Publish visual.";save.disabled=false;asset.disabled=false;upload.disabled=false;caption.disabled=false;palette.disabled=false;colorPicker.disabled=false;addColor.disabled=false;clearColors.disabled=false;refreshPreview();}
  catch(error){if(token!==generation)return;status.textContent="Visual editing is unavailable. The updated Firebase media rules may not be deployed.";save.disabled=true;}
 }
 picker.addEventListener("change",load);
 caption.addEventListener("input",()=>{dirty=true;});
 asset.addEventListener("change",()=>{if(asset.value!=="keep"){currentSource=asset.value==="default"?defaultSrc(currentSlot):asset.value;upload.value="";dirty=true;refreshPreview();}});
 palette.addEventListener("input",()=>{dirty=true;refreshPreview();});
 addColor.addEventListener("click",()=>{try{const colors=paletteColors(palette.value);const color=colorPicker.value.toUpperCase();if(colors.includes(color))return;if(colors.length===8)throw Error("Maximum of eight colors.");palette.value=[...colors,color].join(", ");dirty=true;refreshPreview();}catch(error){status.textContent=error.message;}});
 clearColors.addEventListener("click",()=>{palette.value="";dirty=true;refreshPreview();});
 upload.addEventListener("change",async()=>{const file=upload.files?.[0];if(!file)return;const token=++generation;preparing=true;save.disabled=true;asset.disabled=true;refresh.disabled=true;updateGrid();updateLibrary();status.textContent="Preparing image…";try{const src=await compressImage(file);if(token!==generation)return;currentSource=src;asset.value="keep";dirty=true;refreshPreview();status.textContent="Image ready to publish.";}catch(error){if(token===generation)status.textContent=error.message||"Could not read image.";}finally{if(token===generation){preparing=false;save.disabled=false;asset.disabled=false;refresh.disabled=false;updateGrid();updateLibrary();}}});
 save.addEventListener("click",async()=>{if(busy||preparing||refreshing)return;busy=true;refresh.disabled=true;save.disabled=true;save.textContent="Publishing…";updateGrid();updateLibrary();colorPicker.disabled=true;addColor.disabled=true;clearColors.disabled=true;picker.disabled=true;asset.disabled=true;upload.disabled=true;palette.disabled=true;caption.disabled=true;const slot=currentSlot;try{
  const colors=slot==="palette"?paletteColors(palette.value).join(","):"";
  const src=slot==="palette"?"":currentSource;if(!validSource(src))throw Error("Choose a valid image.");
  await setDoc(reference(db,slot),{src,caption:caption.value.trim().slice(0,180),colors,updatedAt:serverTimestamp()});
  status.textContent="Published. The guest-facing website will update automatically.";dirty=false;records.set(slot,normalizeMedia(slot,{src,caption:caption.value,colors}));applySlot(slot,{src,caption:caption.value,colors});updateGrid();updateLibrary();
 }catch(error){status.textContent="Publication not confirmed: "+(error.message||"Check Firebase rules and retry.");}finally{busy=false;refresh.disabled=false;save.textContent="Publish visual";save.disabled=false;updateGrid();updateLibrary();colorPicker.disabled=false;addColor.disabled=false;clearColors.disabled=false;picker.disabled=false;asset.disabled=false;upload.disabled=false;palette.disabled=false;caption.disabled=false;}});
 async function loadOverview(){
  if(busy||preparing)return;
  refresh.disabled=true;overviewStatus.textContent="Checking current images…";
  // The rules allow individual documents, not collection listing.
  await Promise.all(ALL_MEDIA_SLOTS.map(async slot=>{
   try{records.set(slot,await readMedia(db,slot));errors.delete(slot);}
   catch{errors.add(slot);}
   updateGrid();
  }));
  refresh.disabled=false;
  overviewStatus.textContent=errors.size?"Some images could not be checked. Refresh to retry.":"Current images checked. Select a card to edit.";
  updateLibrary();
 }
 refresh.addEventListener("click",async()=>{
  if(busy||preparing||refreshing||dirty&&!confirm("Discard unsaved image changes and refresh?"))return;
  refreshing=true;save.disabled=true;asset.disabled=true;upload.disabled=true;caption.disabled=true;palette.disabled=true;colorPicker.disabled=true;addColor.disabled=true;clearColors.disabled=true;updateGrid();
  try{await loadOverview();await load();}
  finally{refreshing=false;refresh.disabled=false;updateGrid();updateLibrary();}
 });
 const overview=loadOverview();
 await Promise.all([overview,load()]);
}
