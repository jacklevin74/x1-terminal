import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createHandler} from "../api/ec2-keys.js";

// The Vercel proxy alone, with the EC2 service replaced by a stub. The end-to-end contract with the service
// is covered by tools/ec2-key-registrar/test/proxy.test.js (needs that package's own dependencies).
const OWNER="0x"+"ab".repeat(20),SECRET="5e".repeat(32),HOST="x1-terminal-20261029.vercel.app";
const STATUS=`/api/ec2-keys?op=status&owner=${OWNER}`,CREATE=`/api/ec2-keys?op=create&owner=${OWNER}`;
const JSON_POST={method:"POST",headers:{"content-type":"application/json"},body:"{}"};
async function proxy(t,{env={},reply=()=>Response.json({ok:true})}={}) {
 const seen=[],logs=[],original=console.error;console.error=(...a)=>logs.push(a.join(" "));t.after(()=>{console.error=original;});
 const fetcher=async(url,init)=>{seen.push({url,init});return reply();};
 const server=createServer(createHandler({env:{EC2_KEYS_URL:"https://keys.test",EC2_KEYS_PROXY_SECRET:SECRET,...env},fetcher}));
 await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(()=>server.close());
 const call=async(path,init={})=>{const res=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{...init,headers:{"x-forwarded-host":HOST,...init.headers}});return {status:res.status,text:await res.text()};};
 return {call,seen,logs,sentIp:()=>seen.at(-1).init.headers["X-Forwarded-For"]};
}
test("on Vercel the forwarded client address comes only from headers the platform sets",async t=>{
 const p=await proxy(t,{env:{VERCEL:"1"}});
 await p.call(STATUS,{headers:{"x-forwarded-for":"6.6.6.6, 203.0.113.7","x-real-ip":"203.0.113.7"}});assert.equal(p.sentIp(),"203.0.113.7");
 await p.call(STATUS,{headers:{"x-forwarded-for":"6.6.6.6","x-vercel-forwarded-for":"203.0.113.8"}});assert.equal(p.sentIp(),"203.0.113.8");
 await p.call(STATUS,{headers:{"x-forwarded-for":"6.6.6.6"}});assert.equal(p.sentIp(),undefined); // never the caller-supplied chain
 await p.call(STATUS,{headers:{"x-real-ip":"not an ip","x-forwarded-for":"6.6.6.6"}});assert.equal(p.sentIp(),undefined);
 assert.equal(p.seen.length,4);for(const {init} of p.seen)assert.equal(init.headers["x-real-ip"],undefined);
});
test("off Vercel x-forwarded-for still identifies the client, after x-real-ip",async t=>{
 const p=await proxy(t);
 await p.call(STATUS,{headers:{"x-forwarded-for":"198.51.100.7, 10.0.0.1"}});assert.equal(p.sentIp(),"198.51.100.7");
 await p.call(STATUS,{headers:{"x-forwarded-for":"198.51.100.7","x-real-ip":"2001:db8::1"}});assert.equal(p.sentIp(),"2001:db8::1");
 await p.call(STATUS);assert.equal(p.sentIp(),undefined);
});
test("only an exact localhost or 127.0.0.1 host gets an http origin",async t=>{
 const p=await proxy(t);const origin=async host=>{await p.call(STATUS,{headers:{"x-forwarded-host":host}});return p.seen.at(-1).init.headers.Origin;};
 assert.equal(await origin("localhost:4173"),"http://localhost:4173");assert.equal(await origin("127.0.0.1:4173"),"http://127.0.0.1:4173");assert.equal(await origin("localhost"),"http://localhost");
 assert.equal(await origin("localhost.evil.example"),"https://localhost.evil.example");assert.equal(await origin("127.0.0.1.evil.example"),"https://127.0.0.1.evil.example");
 assert.equal(await origin(HOST),`https://${HOST}`);
 // A browser on the look-alike host over http no longer matches the computed origin.
 assert.equal((await p.call(CREATE,{...JSON_POST,headers:{...JSON_POST.headers,"x-forwarded-host":"localhost.evil.example",origin:"http://localhost.evil.example"}})).status,403);
});
test("content type is matched case-insensitively and checked before the body is read",async t=>{
 const p=await proxy(t);
 for(const type of ["application/json","Application/JSON; charset=utf-8"])assert.equal((await p.call(CREATE,{...JSON_POST,headers:{"content-type":type}})).status,200);
 assert.equal(p.seen.length,2);assert.equal(p.seen[1].init.headers["Content-Type"],"application/json");
 for(const type of ["text/plain","application/jsonx"])assert.equal((await p.call(CREATE,{...JSON_POST,headers:{"content-type":type}})).status,415);
 assert.equal(p.seen.length,2);
 // A refused type is answered without consuming the request stream.
 let read=false,status;const req={method:"POST",url:CREATE,headers:{"content-type":"text/plain",host:HOST},[Symbol.asyncIterator]:async function*(){read=true;yield Buffer.from("{}");}};
 await createHandler({env:{},fetcher:()=>assert.fail()})(req,{setHeader(){},end(){status=this.statusCode;}});
 assert.equal(status,415);assert.equal(read,false);
});
test("the body limit counts bytes, not characters",async t=>{
 const p=await proxy(t);const post=body=>p.call(CREATE,{...JSON_POST,body});
 assert.equal((await post("x".repeat(4096))).status,200);assert.equal(p.seen.at(-1).init.body.length,4096);
 assert.equal((await post("x".repeat(4097))).status,413);
 assert.equal((await post("é".repeat(2048))).status,200);assert.equal((await post("é".repeat(2049))).status,413); // 2 bytes each
 assert.equal(p.seen.length,2);
});
test("upstream replies that are not a JSON object become 502",async t=>{
 for(const body of ["[]",'[{"error":"x"}]',"null",'"text"',"7","not json",JSON.stringify({pad:"é".repeat(40000)})]) {
  const p=await proxy(t,{reply:()=>new Response(body,{headers:{"content-type":"application/json"}})});
  const r=await p.call(STATUS);assert.equal(r.status,502,body.slice(0,20));assert.deepEqual(JSON.parse(r.text),{error:"EC2 key service unavailable."});
 }
 const p=await proxy(t,{reply:()=>Response.json({error:"Too many requests."},{status:429})});
 const r=await p.call(STATUS);assert.equal(r.status,429);assert.deepEqual(JSON.parse(r.text),{error:"Too many requests."});
});
test("failures are logged without secrets, signatures or request bodies",async t=>{
 const body='{"name":"private-body-marker"}',auth='{"signature":"private-auth-marker"}';
 const down=await proxy(t,{reply:()=>{throw Object.assign(new TypeError("fetch failed"),{cause:{code:"ECONNREFUSED"}});}});
 assert.equal((await down.call(CREATE,{...JSON_POST,headers:{...JSON_POST.headers,"x-auth":auth},body})).status,502);
 assert.equal(down.logs.length,1);assert.match(down.logs[0],/^ec2-keys: upstream request failed: TypeError ECONNREFUSED$/);
 const slow=await proxy(t,{reply:()=>{throw new DOMException("timed out","TimeoutError");}});
 assert.equal((await slow.call(STATUS)).status,504);assert.match(slow.logs[0],/TimeoutError/);
 // An unexpected exception inside the handler (here: a clock that throws) is a logged 500.
 const logs=[],original=console.error;console.error=(...a)=>logs.push(a.join(" "));t.after(()=>{console.error=original;});
 const handler=createHandler({env:{EC2_KEYS_URL:"https://keys.test",EC2_KEYS_PROXY_SECRET:SECRET},fetcher:async()=>Response.json({}),now:()=>{throw new RangeError("clock broke");}});
 const server=createServer(handler);await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(()=>server.close());
 const res=await fetch(`http://127.0.0.1:${server.address().port}${CREATE}`,{method:"POST",headers:{"content-type":"application/json","x-forwarded-host":HOST,"x-auth":auth},body});
 assert.equal(res.status,500);assert.deepEqual(await res.json(),{error:"EC2 key service unavailable."});
 assert.deepEqual(logs,["ec2-keys: unexpected error: RangeError clock broke"]);
 for(const line of [...down.logs,...slow.logs,...logs])for(const secret of [SECRET,"private-body-marker","private-auth-marker"])assert.ok(!line.includes(secret));
 const ok=await proxy(t);await ok.call(STATUS);assert.deepEqual(ok.logs,[]);
});
test("registration is a POST-only operation relayed byte for byte",async t=>{
 const p=await proxy(t),path=`/api/ec2-keys?op=registration&owner=${OWNER}`,body='{"message": {"action":"register"},"signature":"0x11"}';
 assert.equal((await p.call(path)).status,405);assert.equal(p.seen.length,0);
 assert.equal((await p.call(path,{...JSON_POST,body})).status,200);
 assert.equal(p.seen[0].init.body.toString(),body);assert.match(p.seen[0].url,/op=registration&/);
});
test("status carries the owner's read session only in x-auth, within its size limit",async t=>{
 const p=await proxy(t),session='{"session":"abc"}';
 await p.call(STATUS,{headers:{"x-auth":session}});assert.equal(p.seen[0].init.headers["X-Auth"],session);assert.equal(p.seen[0].init.headers["Content-Type"],undefined);
 await p.call(STATUS);assert.equal(p.seen[1].init.headers["X-Auth"],undefined);
 await p.call(STATUS,{headers:{"x-auth":"x".repeat(1025)}});assert.equal(p.seen[2].init.headers["X-Auth"],undefined);
 const path=`/api/ec2-keys?op=session&owner=${OWNER}`;
 assert.equal((await p.call(path)).status,405);assert.equal((await p.call(path,JSON_POST)).status,200);
});
