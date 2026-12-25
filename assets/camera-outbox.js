// Only pending JPEGs are retained. No invitation code, OAuth token or
// Drive upload URL is written to the device database. Browser storage is
// best-effort: it can be cleared, evicted, or unavailable in private webviews.
const DB_NAME="mywedding-camera-outbox-v1";
const STORE="captures";
export const OUTBOX_TTL=24*60*60*1000;
const MAX_RECORD_BYTES=40*1024*1024;
const MAX_TOTAL_BYTES=100*1024*1024;
let opened;
function db(){
  if(!opened)opened=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(new Error("Local recovery unavailable"));return;}
    const request=indexedDB.open(DB_NAME,1);
    request.onupgradeneeded=()=>{
      if(!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE,{keyPath:"captureId"});
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Local recovery unavailable"));
    request.onblocked=()=>reject(new Error("Local recovery database blocked"));
  }).catch(error=>{opened=null;throw error});
  return opened;
}
async function transaction(mode,work){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(STORE,mode);
    let result;
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error||new Error("Local recovery error"));
    tx.onabort=()=>reject(tx.error||new Error("Local recovery aborted"));
    try{work(tx.objectStore(STORE),value=>{result=value;});}catch(error){tx.abort();reject(error);}
  });
}
export async function putPendingPhoto(detail,scope){
  if(!scope||!(/^[a-f0-9]{32}$/).test(detail.captureId)||
     !(detail.rawBlob instanceof Blob)||!(detail.blob instanceof Blob))
    throw new Error("Invalid local photograph");
  const bytes=detail.rawBlob.size+detail.blob.size;
  if(bytes<=0||bytes>MAX_RECORD_BYTES)throw new Error("Photograph too large for local recovery");
  // Copy only capture data, not auth, URLs, or arbitrary properties.
  const record={
    captureId:detail.captureId,scope,rawBlob:detail.rawBlob,blob:detail.blob,
    orientation:detail.orientation,filter:detail.filter,facingMode:detail.facingMode,
    capturedAt:detail.capturedAt,thumbnail:detail.thumbnail,createdAt:Date.now(),bytes,
  };
  return transaction("readwrite",(store,set)=>{
    const all=store.getAll();
    all.onsuccess=()=>{
      let total=0;
      for(const item of all.result){
        if(Date.now()-item.createdAt>=OUTBOX_TTL){store.delete(item.captureId);continue;}
        if(item.captureId!==record.captureId)total+=Number(item.bytes)||0;
      }
      if(total+bytes>MAX_TOTAL_BYTES){store.transaction.abort();return;}
      store.put(record);set(record.captureId);
    };
  });
}
export function removePendingPhoto(captureId){
  return transaction("readwrite",(store)=>store.delete(captureId));
}
export function listPendingPhotos(scope){
  return transaction("readwrite",(store,set)=>{
    const all=store.getAll();
    all.onsuccess=()=>{
      const matches=[];
      for(const item of all.result){
        if(Date.now()-item.createdAt>=OUTBOX_TTL){store.delete(item.captureId);continue;}
        if(item.scope===scope)matches.push(item);
      }
      set(matches.sort((a,b)=>a.createdAt-b.createdAt));
    };
  });
}
export function pendingPhotoIds(scope){
  return listPendingPhotos(scope).then(items=>items.map(item=>item.captureId));
}
