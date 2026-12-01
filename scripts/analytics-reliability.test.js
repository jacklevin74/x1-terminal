import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { collectionParams, collectToFiles } from "../server/analytics/collect.js";
import { buildReport, reportParams } from "../server/analytics/report.js";
import { readRemoteSnapshot, RemoteError } from "../server/analytics/remote.js";
const user=`0x${"ab".repeat(20)}`;
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),"x1-reliability-"));try{await mkdir(join(dir,"fills"));await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
const day=()=>collectionParams(new URLSearchParams("from=2026-10-29&to=2026-10-29"),new Date("2026-10-31"));
const fill=p=>({time:String(Date.parse("2026-10-29T00:00:00Z")),user,coin:"BTC",px:"100",sz:"1",closedPnl:"0",builderFee:"0.05",tid:"1",builder:p.builder});
const temps=async dir=>[...await readdir(dir),...await readdir(join(dir,"fills"))].filter(name=>name.endsWith(".tmp"));

test("collector refuses to replace a collection.json it cannot read",async()=>fixture(async dir=>{
 const p=day(),file=join(dir,"collection.json");let calls=0;const fetcher=async()=>{calls++;return Response.json({data:[fill(p)]});};
 await writeFile(file,'{"snapshots":[{"file":"quicknode-');
 await assert.rejects(collectToFiles(p,{directory:dir,fetcher,key:"test-key"}),/collection\.json/);
 assert.equal(await readFile(file,"utf8"),'{"snapshots":[{"file":"quicknode-');assert.equal(calls,0);
 await rm(file);await mkdir(file);
 await assert.rejects(collectToFiles(p,{directory:dir,fetcher,key:"test-key"}),/collection\.json/);assert.equal(calls,0);
 await rm(file,{recursive:true});
 const result=await collectToFiles(p,{directory:dir,fetcher,key:"test-key"});assert.equal(result.fills,1);assert.equal(JSON.parse(await readFile(file,"utf8")).run.status,"succeeded");
}));
test("collector removes its temp file when a snapshot cannot be moved into place",async()=>fixture(async dir=>{
 const p=day(),blocked=join(dir,"fills",`quicknode-${p.builder}-2026-10-29.json`);await mkdir(blocked);await writeFile(join(blocked,"keep"),"x");
 await assert.rejects(collectToFiles(p,{directory:dir,fetcher:async()=>Response.json({data:[fill(p)]}),key:"test-key"}));
 assert.deepEqual(await temps(dir),[]);assert.equal(JSON.parse(await readFile(join(dir,"collection.json"),"utf8")).run.status,"failed");
}));
test("concurrent collector writes in one process do not share a temp file",async()=>fixture(async dir=>{
 const p=day(),fetcher=async()=>Response.json({data:[fill(p)]});
 const results=await Promise.all(Array.from({length:8},()=>collectToFiles(p,{directory:dir,fetcher,key:"test-key"})));assert.equal(results.every(result=>result.fills===1),true);
 assert.deepEqual(await temps(dir),[]);assert.equal(JSON.parse(await readFile(join(dir,"collection.json"),"utf8")).run.status,"succeeded");
 assert.equal(JSON.parse(await readFile(join(dir,"fills",`quicknode-${p.builder}-2026-10-29.json`),"utf8")).length,1);
}));
test("report flags an unreadable collection.json instead of treating it as absent",async()=>fixture(async dir=>{
 const params=reportParams(new URLSearchParams());await writeFile(join(dir,"fills","fills.json"),JSON.stringify([fill(params)]));
 let report=await buildReport(params,dir);assert.deepEqual(report.coverage.warnings,[]);
 await writeFile(join(dir,"collection.json"),"{broken");report=await buildReport(params,dir);
 assert.equal(report.collection,null);assert.equal(report.coverage.warnings.length,1);assert.match(report.coverage.warnings[0],/collection\.json/);
}));
test("snapshot directory swap keeps the previous directory when the new one cannot be moved in",async()=>fixture(async dir=>{
 const {swapDirectory}=await import("../server/analytics/swap.js");
 const output=join(dir,"published"),stage=join(dir,"stage","next"),aside=join(dir,"stage","previous");
 await swapDirectory(stage,output,aside).then(()=>assert.fail("must reject"),error=>assert.equal(error.code,"ENOENT"));
 await mkdir(output);await writeFile(join(output,"marker"),"old");
 await swapDirectory(stage,output,aside).then(()=>assert.fail("must reject"),error=>assert.equal(error.code,"ENOENT"));
 assert.equal(await readFile(join(output,"marker"),"utf8"),"old");assert.deepEqual(await readdir(dir),["fills","published"]);
 await mkdir(stage,{recursive:true});await writeFile(join(stage,"marker"),"new");await mkdir(aside);await writeFile(join(aside,"stale"),"x");
 await swapDirectory(stage,output,aside);assert.equal(await readFile(join(output,"marker"),"utf8"),"new");assert.deepEqual(await readdir(join(dir,"stage")),[]);
 await rm(output,{recursive:true});await mkdir(stage);await writeFile(join(stage,"marker"),"first");
 await swapDirectory(stage,output,aside);assert.equal(await readFile(join(output,"marker"),"utf8"),"first");
}));
test("stored snapshot problems are not reported as storage outages",async()=>{
 const builder=reportParams(new URLSearchParams()).builder,databaseUrl="postgresql://user:private-password@ep-example.us-east-2.aws.neon.tech/db";
 const neon=rows=>readRemoteSnapshot(builder,{databaseUrl,fetcher:async()=>Response.json({rows})});
 await assert.rejects(neon([[JSON.stringify({schemaVersion:1,builder,fills:[]})]]),error=>error instanceof RemoteError&&error.status===400&&!/unavailable/.test(error.message));
 await assert.rejects(neon([["{broken"]]),error=>error instanceof RemoteError&&/Stored analytics snapshot is invalid/.test(error.message));
 await assert.rejects(readRemoteSnapshot(builder,{databaseUrl,fetcher:async()=>{throw new Error(databaseUrl);}}),error=>error instanceof RemoteError&&error.status===503&&/unavailable/.test(error.message)&&!error.message.includes("private-password"));
 assert.equal(await neon([]),null);
});
test("Blob reads report empty or interrupted bodies as storage errors",async()=>{
 const builder=reportParams(new URLSearchParams()).builder,token="vercel_blob_rw_teststore_private-token";
 await assert.rejects(readRemoteSnapshot(builder,{token,databaseUrl:"",fetcher:async()=>new Response(null,{status:200})}),error=>error instanceof RemoteError&&error.status===503);
 const broken=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode("{"));controller.error(new Error(`socket closed ${token}`));}});
 await assert.rejects(readRemoteSnapshot(builder,{token,databaseUrl:"",fetcher:async()=>new Response(broken,{status:200})}),error=>error instanceof RemoteError&&error.status===503&&/unavailable/.test(error.message)&&!error.message.includes(token));
 const big=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(1024*1024));}});
 await assert.rejects(readRemoteSnapshot(builder,{token,databaseUrl:"",fetcher:async()=>new Response(big,{status:200})}),error=>error instanceof RemoteError&&error.status===413);
});
test("local analytics server logs unexpected errors and never writes after headers are sent",async()=>{
 const {analyticsListener}=await import("../server/analytics/http.js");
 const run=headersSent=>new Promise(done=>{const logged=[];const res={headersSent,setHeader(){},end(body){done({res,logged,body});},destroy(){done({res,logged,destroyed:true});}};analyticsListener({method:"GET",url:"http://["},res,(...args)=>logged.push(args.join(" ")));});
 let result=await run(false);assert.equal(result.res.statusCode,500);assert.deepEqual(JSON.parse(result.body),{error:"Request failed"});assert.equal(result.logged.length,1);assert.match(result.logged[0],/Invalid URL/);
 result=await run(true);assert.equal(result.destroyed,true);assert.equal(result.res.statusCode,undefined);assert.equal(result.logged.length,1);
});
const setup=resolve("scripts/configure-analytics-remote.js"),publishToken="t".repeat(40);
async function remoteSetup(run){const dir=await mkdtemp(join(tmpdir(),"x1-remote-setup-"));
 try{await mkdir(join(dir,"bin"));await writeFile(join(dir,"bin","npx"),"#!/bin/sh\nexit 0\n",{mode:0o755});
  await run(dir,()=>spawnSync(process.execPath,[setup,"https://example.vercel.app"],{cwd:dir,env:{PATH:join(dir,"bin"),ANALYTICS_PUBLISH_TOKEN:publishToken},encoding:"utf8"}));
 }finally{await rm(dir,{recursive:true,force:true});}
}
const posix=process.platform!=="win32";
test("remote setup creates .env when it is absent and keeps unrelated lines",{skip:!posix},async()=>remoteSetup(async(dir,spawn)=>{
 let result=spawn();assert.equal(result.status,0,result.stderr);assert.equal(await readFile(join(dir,".env"),"utf8"),`\nANALYTICS_REMOTE_URL=https://example.vercel.app\nANALYTICS_PUBLISH_TOKEN=${publishToken}\n`);
 await writeFile(join(dir,".env"),"KEEP=1\nANALYTICS_REMOTE_URL=https://old.example\n");result=spawn();assert.equal(result.status,0,result.stderr);
 assert.equal(await readFile(join(dir,".env"),"utf8"),`KEEP=1\nANALYTICS_REMOTE_URL=https://example.vercel.app\nANALYTICS_PUBLISH_TOKEN=${publishToken}\n`);
}));
test("remote setup does not overwrite a .env it cannot read",{skip:!posix||process.getuid?.()===0},async()=>remoteSetup(async(dir,spawn)=>{
 const file=join(dir,".env");await writeFile(file,"KEEP=1\n");await chmod(file,0o200);
 const result=spawn();await chmod(file,0o600);
 assert.equal(result.status,1);assert.equal(await readFile(file,"utf8"),"KEEP=1\n");assert.match(result.stderr,/\.env/);assert.equal((result.stdout+result.stderr).includes(publishToken),false);
}));
