import { rename, rm } from "node:fs/promises";
// Replaces `output` with `stage` without ever deleting `output` first: the old
// directory is parked at `aside`, and moved back if `stage` cannot take its place.
export async function swapDirectory(stage,output,aside) {
 await rm(aside,{recursive:true,force:true});let parked=false;
 try{await rename(output,aside);parked=true;}catch(error){if(error.code!=="ENOENT")throw error;}
 try{await rename(stage,output);}
 catch(error){if(parked)await rename(aside,output);throw error;}
 await rm(aside,{recursive:true,force:true});
}
