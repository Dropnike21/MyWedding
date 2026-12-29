import {REFERENCE_LIMIT} from "./venue-model.js?v=7";
// Decode local raster files, flatten onto white, and re-encode. Original
// filenames, metadata and bytes are not stored or uploaded.
export async function prepareReferenceImage(file){
 if(!file||!["image/png","image/jpeg"].includes(file.type)||file.size>15*1024*1024)throw Error("Choose a PNG or JPEG image up to 15 MB.");
 const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(!(file.type==="image/png"?png:jpeg))throw Error("The file is not a valid PNG or JPEG image.");
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>40000000)throw Error("Image dimensions are too large.");
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw Error("Image processing is unavailable in this browser.");
  for(let size=1800;size>=500;size=Math.floor(size*.75)){
   const scale=Math.min(1,size/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.85,.7,.55]){
    const data=canvas.toDataURL("image/jpeg",quality);
    if(data.length<=REFERENCE_LIMIT)return {data,pixelWidth:canvas.width,pixelHeight:canvas.height};
   }
  }
  throw Error("The image cannot be compressed enough. Crop the floor plan or use a simpler image.");
 }finally{URL.revokeObjectURL(url);}
}
