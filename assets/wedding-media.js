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
function applySlot(slot,data){
 const media=normalizeMedia(slot,data);if(!media)return;
 for(const el of document.querySelectorAll('[data-media-slot="'+slot+'"]')){
  if(slot==="palette"){
   el.replaceChildren();
   for(const color of media.colors){const swatch=document.createElement("div");swatch.className="wedding-swatch";const sample=document.createElement("span");sample.style.backgroundColor=color;const label=document.createElement("small");label.textContent=color;swatch.append(sample,label);el.append(swatch);}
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
export async function mountMediaEditor(container,slots){
 if(!container)return;
 const db=database();let currentSlot=slots[0],currentSource="",generation=0,busy=false;
 const picker=node("select","",{"aria-label":"Image placement"});
 for(const slot of slots){const option=node("option",MEDIA_SLOTS[slot][0],{value:slot});picker.append(option);}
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
 container.replaceChildren(node("h3","Website & invitation visuals"),node("p","Choose an existing photoshoot image or upload your own example. These visuals are public once published; use only photos and references you have permission to share."),field("Placement",picker),assetField,uploadField,paletteField,colorTools,field("Caption",caption),preview,swatches,save,status);
 const refreshPreview=()=>{preview.hidden=!currentSource||currentSlot==="palette";if(currentSource)preview.src=currentSource;swatches.replaceChildren();if(currentSlot==="palette"){try{for(const color of paletteColors(palette.value)){const swatch=node("span",color);swatch.style.backgroundColor=color;swatch.style.color="#111";swatch.style.textShadow="0 0 3px white";swatches.append(swatch)}}catch{}}};
 async function load(){
  const token=++generation;currentSlot=picker.value;currentSource=defaultSrc(currentSlot);asset.value="keep";upload.value="";caption.value="";palette.value="";
  asset.disabled=true;upload.disabled=true;caption.disabled=true;palette.disabled=true;colorPicker.disabled=true;addColor.disabled=true;clearColors.disabled=true;const isPalette=currentSlot==="palette";assetField.hidden=isPalette;uploadField.hidden=isPalette;paletteField.hidden=!isPalette;colorTools.hidden=!isPalette;save.disabled=true;status.textContent="Loading visual…";refreshPreview();
  try{const snap=await getDoc(reference(db,currentSlot));if(token!==generation)return;const data=normalizeMedia(currentSlot,snap.data());currentSource=data.src;caption.value=data.caption;palette.value=data.colors.join(", ");status.textContent="Ready. Changes are published only when you click Publish visual.";save.disabled=false;asset.disabled=false;upload.disabled=false;caption.disabled=false;palette.disabled=false;colorPicker.disabled=false;addColor.disabled=false;clearColors.disabled=false;refreshPreview();}
  catch(error){if(token!==generation)return;status.textContent="Visual editing is unavailable. The updated Firebase media rules may not be deployed.";save.disabled=true;}
 }
 picker.addEventListener("change",load);
 asset.addEventListener("change",()=>{if(asset.value!=="keep"){currentSource=asset.value==="default"?defaultSrc(currentSlot):asset.value;upload.value="";refreshPreview();}});
 palette.addEventListener("input",refreshPreview);
 addColor.addEventListener("click",()=>{try{const colors=paletteColors(palette.value);const color=colorPicker.value.toUpperCase();if(colors.includes(color))return;if(colors.length===8)throw Error("Maximum of eight colors.");palette.value=[...colors,color].join(", ");refreshPreview();}catch(error){status.textContent=error.message;}});
 clearColors.addEventListener("click",()=>{palette.value="";refreshPreview();});
 upload.addEventListener("change",async()=>{const file=upload.files?.[0];if(!file)return;const token=++generation;save.disabled=true;asset.disabled=true;status.textContent="Optimizing image…";try{const src=await compressImage(file);if(token!==generation)return;currentSource=src;asset.value="keep";refreshPreview();status.textContent="Image ready to publish.";}catch(error){if(token===generation)status.textContent=error.message||"Could not read image.";}finally{if(token===generation){save.disabled=false;asset.disabled=false;}}});
 save.addEventListener("click",async()=>{if(busy)return;busy=true;save.disabled=true;colorPicker.disabled=true;addColor.disabled=true;clearColors.disabled=true;picker.disabled=true;asset.disabled=true;upload.disabled=true;palette.disabled=true;caption.disabled=true;const slot=currentSlot;try{
  const colors=slot==="palette"?paletteColors(palette.value).join(","):"";
  const src=slot==="palette"?"":currentSource;if(!validSource(src))throw Error("Choose a valid image.");
  await setDoc(reference(db,slot),{src,caption:caption.value.trim().slice(0,180),colors,updatedAt:serverTimestamp()});
  status.textContent="Published. The guest-facing website will update automatically.";applySlot(slot,{src,caption:caption.value,colors});
 }catch(error){status.textContent="Publication not confirmed: "+(error.message||"Check Firebase rules and retry.");}finally{busy=false;save.disabled=false;colorPicker.disabled=false;addColor.disabled=false;clearColors.disabled=false;picker.disabled=false;asset.disabled=false;upload.disabled=false;palette.disabled=false;caption.disabled=false;}});
 await load();
}
