import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPublicKey,randomBytes} from 'node:crypto';
import {ethers} from 'ethers';
import {createService,DOMAIN,TYPES} from '../src/service.js';
import {createSessions} from '../src/sessions.js';
import {keyPolicy,kmsTarget,lifecycleRoleFor} from '../src/kms.js';
import {REGISTRATION_DOMAIN,REGISTRATION_TYPES,RegistrarUnavailable,parseRegistration,registrationAdapter} from '../src/registration.js';

const S='698936856402',OLD='938952892987';
const ARN=`arn:aws:kms:us-east-2:${S}:key/11111111-2222-3333-4444-555555555555`;
const FN=`arn:aws:lambda:us-east-2:${S}:function:hl-api-keys-registrar`;
const role=(name,account=S)=>`arn:aws:iam::${account}:role/${name}`;

// ---- key policy and target account ----
test('key policy for the signer account equals "Required key policy" in API_KEYS_SIGNER.md',()=>{
 const window='kms:ScheduleKeyDeletionPendingWindowInDays',lifecycle={AWS:role('x1-ec2-key-lifecycle')},signer={AWS:role('hl-api-keys-signer')};
 assert.deepEqual(JSON.parse(keyPolicy(S,role('x1-ec2-key-lifecycle'),role('hl-api-keys-signer'))),{Version:'2012-10-17',Id:'x1-terminal-ec2-api-key',Statement:[
  {Sid:'EnableIamPolicies',Effect:'Allow',Principal:{AWS:`arn:aws:iam::${S}:root`},Action:'kms:*',Resource:'*'},
  {Sid:'SignerMaySign',Effect:'Allow',Principal:signer,Action:['kms:Sign','kms:GetPublicKey','kms:DescribeKey'],Resource:'*'},
  {Sid:'OnlyTheSignerMaySign',Effect:'Deny',Principal:'*',Action:'kms:Sign',Resource:'*',Condition:{ArnNotEquals:{'aws:PrincipalArn':role('hl-api-keys-signer')}}},
  {Sid:'LifecycleOnly',Effect:'Allow',Principal:lifecycle,Action:['kms:DescribeKey','kms:DisableKey','kms:EnableKey','kms:CancelKeyDeletion'],Resource:'*'},
  {Sid:'LifecycleScheduleDeletion',Effect:'Allow',Principal:lifecycle,Action:'kms:ScheduleKeyDeletion',Resource:'*',Condition:{NumericGreaterThanEquals:{[window]:'7'},NumericLessThanEquals:{[window]:'30'}}},
 ]});
 assert.equal(JSON.parse(keyPolicy(OLD,role('x1-ec2-key-lifecycle',OLD))).Statement.length,3); // current deployment: unchanged
});
test('the target account is explicit, consistent, and never creates unusable keys in the signer account',()=>{
 const old={registrarRoleArn:role('x1-ec2-key-registrar',OLD),lifecycleRoleArn:role('x1-ec2-key-lifecycle',OLD)};
 const current=kmsTarget(old);assert.equal(current.registrar.account,OLD);assert.equal(current.signer,null);
 const next={registrarRoleArn:role('x1-ec2-key-registrar'),lifecycleRoleArn:role('x1-ec2-key-lifecycle')};
 assert.throws(()=>kmsTarget(next),/X1_SIGNER_ROLE_ARN is required/);
 assert.throws(()=>kmsTarget({...next,signerRoleArn:role('hl-api-keys-signer',OLD)}),/one account/);
 assert.throws(()=>kmsTarget({...next,signerRoleArn:role('hl-policy-signer')}),/not configured/);
 assert.throws(()=>kmsTarget({...next,lifecycleRoleArn:old.lifecycleRoleArn,signerRoleArn:role('hl-api-keys-signer')}),/one account/);
 const target=kmsTarget({...next,signerRoleArn:role('hl-api-keys-signer'),legacyLifecycleRoleArn:old.lifecycleRoleArn});
 assert.equal(lifecycleRoleFor(target,ARN).account,S);assert.equal(lifecycleRoleFor(target,ARN.replace(S,OLD)).account,OLD);
 assert.throws(()=>lifecycleRoleFor(target,ARN.replace(S,'111122223333')),/No lifecycle role/);
 assert.throws(()=>lifecycleRoleFor(kmsTarget({...next,signerRoleArn:role('hl-api-keys-signer')}),ARN.replace(S,OLD)),/No lifecycle role/);
});
test('signer-account deploy templates resolve to a valid target',()=>{
 const deploy=new URL('../deploy/',import.meta.url);
 const env=Object.fromEntries(readFileSync(new URL('signer-account.env.example',deploy),'utf8').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split('=')));
 const t=kmsTarget({registrarRoleArn:env.X1_REGISTRAR_ROLE_ARN,lifecycleRoleArn:env.X1_LIFECYCLE_ROLE_ARN,signerRoleArn:env.X1_SIGNER_ROLE_ARN,legacyLifecycleRoleArn:env.X1_LEGACY_LIFECYCLE_ROLE_ARN});
 assert.equal(t.registrar.account,S);assert.equal(env.X1_REGISTRATION_FUNCTION_ARN,FN);
 const policy=JSON.parse(readFileSync(new URL('instance-assume-policy.signer-account.json',deploy),'utf8'));
 assert.deepEqual(policy.Statement[0].Resource,[t.registrar.arn,t.lifecycle.arn,t.legacyLifecycle.arn]);
});

// ---- EIP-712 contract ----
test('typed data matches the test vector in API_KEYS_SIGNER.md',async()=>{
 const wallet=new ethers.Wallet('0x'+'11'.repeat(32));
 const message={action:'register',owner:'0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A',accountId:'3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b',kmsKeyArn:ARN,agent:'0x'+'22'.repeat(20),vault:ethers.ZeroAddress,mainAccount:'0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A',maxGrossLev:'2.5',maxOrderUsd:'500',maxLeverageSetting:'3',maxOrdersPerMin:'',dexes:['','xyz'],nonce:'0123456789abcdef0123456789abcdef',timestamp:1798243200000};
 assert.equal(ethers.TypedDataEncoder.hash(REGISTRATION_DOMAIN,REGISTRATION_TYPES,message),'0x639783fac5d08d6428a9d70bdaac7b78ea977eda2cb701a99da4e883bfd18f59');
 assert.equal(await wallet.signTypedData(REGISTRATION_DOMAIN,REGISTRATION_TYPES,message),'0xcfe89b9d6a61908231fc484c3478d67638c2c782ad5e3c894c557bc5d7d275b22d55bd0ce5ea80360987193d5293535387b56495997b0369ee4e22f5fa2795231b');
});
test('a read matches its test vector in API_KEYS_SIGNER.md',async()=>{
 const wallet=new ethers.Wallet('0x'+'11'.repeat(32)),zero=ethers.ZeroAddress;
 const message={action:'read',owner:wallet.address,accountId:'3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b',kmsKeyArn:'',agent:zero,vault:zero,mainAccount:zero,maxGrossLev:'',maxOrderUsd:'',maxLeverageSetting:'',maxOrdersPerMin:'',dexes:[],nonce:'fedcba9876543210fedcba9876543210',timestamp:1798243200000};
 const signature='0x61660a5fa14bb1b1f8e001446e342c1859f67e280c13448e115635ca53908a8e1a5890f102c6ed97e9d7972f3668c52b6c0da2b75d9f44fcf119d8b2dd886ee41c';
 assert.equal(ethers.TypedDataEncoder.hash(REGISTRATION_DOMAIN,REGISTRATION_TYPES,message),'0x845314729579c172cad398e67475c6522d67c55dcf99f0d10596aa392c54aeb7');
 assert.equal(await wallet.signTypedData(REGISTRATION_DOMAIN,REGISTRATION_TYPES,message),signature);
 assert.deepEqual(parseRegistration(JSON.stringify({message,signature})),{message,signature});
});

// ---- Lambda adapter ----
const lambda=reply=>{const sent=[];return {sent,client:{send:async(command)=>{sent.push(command.input);return reply(command.input);}}};};
const payload=value=>({Payload:Buffer.from(JSON.stringify(value))});
test('the adapter invokes only hl-api-keys-registrar, once, with exactly the signed envelope',async()=>{
 const signed={message:{action:'enable',accountId:'a'},signature:'0x1'};
 const ok=lambda(()=>payload({ok:true,action:'enable',accountId:'a',enabled:true}));
 assert.equal((await registrationAdapter({functionArn:FN,client:ok.client}).invoke({...signed,extra:1})).enabled,true);
 assert.equal(ok.sent.length,1);assert.equal(ok.sent[0].FunctionName,FN);assert.equal(ok.sent[0].InvocationType,'RequestResponse');
 assert.deepEqual(JSON.parse(Buffer.from(ok.sent[0].Payload).toString()),signed);
 for(const arn of [undefined,FN.replace(S,OLD),FN.replace('hl-api-keys-registrar','hl-policy-signer'),FN+':1'])assert.throws(()=>registrationAdapter({functionArn:arn,client:ok.client}),/not configured/);
 const run=reply=>registrationAdapter({functionArn:FN,client:lambda(reply).client}).invoke(signed);
 assert.deepEqual(await run(()=>payload({ok:false,reason:'nonce already used'})),{ok:false,reason:'nonce already used'});
 await assert.rejects(run(()=>{throw Object.assign(Error('no'),{name:'AccessDeniedException'});}),RegistrarUnavailable);
 for(const unknown of [()=>payload({ok:false,reason:'registrar error'}),()=>({...payload({}),FunctionError:'Unhandled'}),()=>payload({ok:true,action:'disable',accountId:'a',enabled:false}),()=>payload(null),()=>{throw Error('timeout');}])
  await assert.rejects(run(unknown),e=>!(e instanceof RegistrarUnavailable));
});

// ---- service relay ----
const LIMITS={maxGrossLev:5,maxOrderUsd:2500,maxLeverageSetting:5,maxOrdersPerMin:120,dexes:['','xyz']};
async function fixture(t,{arn=ARN,invoke,registrar=true,options={}}={}){
 const dir=mkdtempSync(join(tmpdir(),'x1-reg-')),wallet=ethers.Wallet.createRandom(),key=ethers.Wallet.createRandom(),owner=wallet.address.toLowerCase();
 const pub=ethers.SigningKey.computePublicKey(key.privateKey,false).slice(4),b64=h=>Buffer.from(h,'hex').toString('base64url');
 const spki=createPublicKey({key:{kty:'EC',crv:'secp256k1',x:b64(pub.slice(0,64)),y:b64(pub.slice(64))},format:'jwk'}).export({type:'spki',format:'der'});
 const invoked=[],audit=[],kmsCalls=[];
 const reply=invoke??(({message:m})=>({ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS}));
 const service=createService({file:join(dir,'k.sqlite'),audit:e=>audit.push(e),registrar:registrar?{invoke:async s=>{invoked.push(s);return reply(s,invoked.length);}}:null,
  kms:{create:async()=>({arn}),publicKey:async()=>({spki,spec:'ECC_SECG_P256K1',usage:'SIGN_VERIFY'}),disable:async()=>{kmsCalls.push('disable');},enable:async()=>{kmsCalls.push('enable');},scheduleDeletion:async()=>{kmsCalls.push('delete');return {};},cancelDeletion:async()=>{}},...options});
 t.after(()=>{service.close();rmSync(dir,{recursive:true,force:true});});
 async function envelope(action,body){const raw=JSON.stringify(body),nonce=service.nonce(owner).nonce,timestamp=Date.now();
  const signature=await wallet.signTypedData(DOMAIN,TYPES,{action,target:owner,nonce,timestamp:BigInt(timestamp),bodyHash:ethers.keccak256(ethers.toUtf8Bytes(raw))});return [raw,JSON.stringify({nonce,timestamp,signature})];}
 const id=(await service.create(owner,...await envelope('create',{owner,name:'K',days:30}))).createdAgentId;
 const sign=async(action,over={},signer=wallet)=>{const message={action,owner,accountId:id,kmsKeyArn:arn,agent:key.address,vault:ethers.ZeroAddress,mainAccount:owner,maxGrossLev:'',maxOrderUsd:'',maxLeverageSetting:'',maxOrdersPerMin:'',dexes:[],nonce:randomBytes(16).toString('hex'),timestamp:Date.now(),...over};
  return {message,signature:await signer.signTypedData(REGISTRATION_DOMAIN,REGISTRATION_TYPES,message)};};
 const send=signed=>service.registration(owner,JSON.stringify(signed));
 const manage=async op=>service.manage(op,owner,...await envelope(op,{id,owner}));
 const signRead=(over={})=>sign('read',{kmsKeyArn:'',agent:ethers.ZeroAddress,mainAccount:ethers.ZeroAddress,...over});
 const {session}=service.session(owner,...await envelope('session',{owner})),auth=JSON.stringify({session:session.token});audit.length=1; // keep only the create
 return {service,owner,id,key,envelope,sign,signRead,send,manage,invoked,kmsCalls,audit,auth,agent:()=>service.status(owner,auth).agents[0],publicAgent:()=>service.status(owner).agents[0]};
}
const status=code=>e=>e.status===code;
test('register → enable → update → disable relays the owner envelope unchanged and records the state',async t=>{
 const f=await fixture(t);assert.equal(f.service.status(f.owner).capabilities.register,true);
 assert.equal(f.agent().kmsKeyArn,ARN);assert.equal(f.agent().registration,null);
 const signed=await f.sign('register',{maxOrderUsd:'100'});
 const r=await f.send(signed);assert.equal(r.updatedAgentId,f.id);assert.deepEqual(f.invoked[0],signed);
 assert.equal(f.agent().registration.enabled,false);assert.equal(f.agent().registration.registered,true);assert.equal(f.agent().registration.mainAccount,f.owner);assert.equal(f.agent().registration.vault,null);
 await assert.rejects(async()=>f.send(await f.sign('register')),status(409));
 await f.send(await f.sign('enable'));assert.equal(f.agent().registration.enabled,true);assert.equal(f.agent().registration.maxOrderUsd,'2500'); // the Lambda's stored value
 await f.send(await f.sign('update',{dexes:['xyz'],maxGrossLev:'2'}));
 assert.deepEqual(f.agent().registration.dexes,['xyz']);assert.equal(f.agent().registration.maxOrderUsd,'');assert.equal(f.agent().registration.enabled,false); // enabled as the Lambda reports it
 await f.send(await f.sign('disable'));assert.equal(f.agent().registration.enabled,false);
 assert.deepEqual(f.audit.slice(1).map(e=>`${e.op}:${e.result}`),['registration:register:ok','registration:enable:ok','registration:update:ok','registration:disable:ok']);
 assert.ok(!JSON.stringify(f.audit).includes('arn:')&&!JSON.stringify(f.audit).includes(signed.signature));
});
test('altered fields, other signers, stale signatures and malformed envelopes never reach the Lambda',async t=>{
 const f=await fixture(t),good=await f.sign('register',{maxOrderUsd:'100'});
 for(const over of [{maxOrderUsd:'2500'},{action:'enable'},{vault:'0x'+'33'.repeat(20)},{dexes:['xyz']},{timestamp:good.message.timestamp+1},{nonce:'0'.repeat(32)}])
  await assert.rejects(f.send({...good,message:{...good.message,...over}}),status(403));
 await assert.rejects(async()=>f.send(await f.sign('register',{},ethers.Wallet.createRandom())),status(403));
 await assert.rejects(async()=>f.send(await f.sign('register',{timestamp:Date.now()-301000})),status(401));
 for(const bad of [{...good,extra:1},{message:good.message},{...good,message:{...good.message,extra:1}},{...good,message:{...good.message,maxOrderUsd:100}},{...good,signature:'0x12'}])await assert.rejects(f.send(bad),status(400));
 await assert.rejects(async()=>f.send(await f.sign('register',{kmsKeyArn:ARN.replace('1111','2222')})),status(400));
 await assert.rejects(async()=>f.send(await f.sign('register',{agent:'0x'+'44'.repeat(20)})),status(400));
 await assert.rejects(async()=>f.send(await f.sign('register',{accountId:'11111111-1111-1111-1111-111111111111'})),status(404));
 assert.equal(f.invoked.length,0);
});
test('another owner cannot register a key that is not theirs',async t=>{
 const f=await fixture(t),intruder=ethers.Wallet.createRandom(),other=intruder.address.toLowerCase();
 const signed=await f.sign('register',{owner:other,mainAccount:other},intruder);
 await assert.rejects(f.service.registration(other,JSON.stringify(signed)),status(403));assert.equal(f.invoked.length,0);
});
test('KMS disable and delete are refused until the signer record is confirmed disabled',async t=>{
 const f=await fixture(t);await f.send(await f.sign('register'));await f.send(await f.sign('enable'));
 for(const op of ['disable','delete'])await assert.rejects(f.manage(op),e=>e.status===409&&/at the signer first/.test(e.message));
 assert.deepEqual(f.kmsCalls,[]);assert.equal(f.agent().state,'awaiting_approval');
 await f.send(await f.sign('disable'));assert.equal(f.agent().state,'awaiting_approval'); // an abandoned second signature leaves only KMS enabled
 await f.manage('disable');assert.deepEqual(f.kmsCalls,['disable']);assert.equal(f.agent().state,'disabled');
 await assert.rejects(async()=>f.send(await f.sign('enable')),status(409));
 await f.manage('enable');await f.send(await f.sign('enable'));assert.equal(f.agent().registration.enabled,true);
 await f.send(await f.sign('disable'));await f.manage('delete');assert.equal(f.agent().state,'pending_deletion');
});
test('an enable or disable with an unknown outcome also blocks the KMS disable',async t=>{
 let mode='ok';const f=await fixture(t,{invoke:({message:m})=>{if(mode==='timeout')throw Error('timeout');if(mode==='refuse')return {ok:false,reason:'nonce already used'};if(mode==='down')throw new RegistrarUnavailable('x');return {ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS};}});
 await f.send(await f.sign('register'));
 for(const [m,code] of [['refuse',409],['down',503]]){mode=m;await assert.rejects(async()=>f.send(await f.sign('enable')),status(code));assert.deepEqual(f.agent().registration.unconfirmed,[]);}
 mode='timeout';await assert.rejects(async()=>f.send(await f.sign('enable')),status(502));
 assert.deepEqual(f.agent().registration.unconfirmed,['enabled']);await assert.rejects(f.manage('disable'),status(409));
 await assert.rejects(async()=>f.send(await f.sign('disable')),status(502));await assert.rejects(f.manage('disable'),status(409));
 mode='ok';await f.send(await f.sign('disable'));await f.manage('disable');assert.deepEqual(f.kmsCalls,['disable']);
});
test('the intent to enable is stored before the Lambda is called, so a crash cannot hide it',async t=>{
 let during;const f=await fixture(t,{invoke:({message:m})=>{if(m.action==='enable')during=f.agent().registration.unconfirmed;return {ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS};}});
 await f.send(await f.sign('enable'));assert.ok(during.includes('enabled')); // also for a record this service did not know
 assert.equal(f.agent().registration.enabled,true);
});
test('a disable the signer has no record for leaves nothing to disable',async t=>{
 const f=await fixture(t,{invoke:({message:m})=>m.action==='disable'?{ok:false,reason:'no such account for this owner'}:{ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS}});
 await f.send(await f.sign('register'));await f.send(await f.sign('enable'));
 await f.send(await f.sign('disable'));assert.equal(f.agent().registration,null);await f.manage('disable');assert.deepEqual(f.kmsCalls,['disable']);
});

// ---- private status fields ----
const PRIVATE=['kmsKeyArn','vault','mainAccount','maxGrossLev','maxOrderUsd','maxLeverageSetting','maxOrdersPerMin','dexes','signedAt','problem'];
test('status without a session returns no ARN, trading account or limits',async t=>{
 const f=await fixture(t);await f.send(await f.sign('register',{maxOrderUsd:'100'}));
 assert.equal(f.agent().kmsKeyArn,ARN);assert.equal(f.agent().registration.mainAccount,f.owner);
 for(const auth of [undefined,'','not json','null','[]','{}','{"session":5}',JSON.stringify({session:'0'.repeat(64)}),JSON.stringify({session:f.auth})]){
  const s=f.service.status(f.owner,auth),text=JSON.stringify(s);
  assert.deepEqual(s.agents[0].registration,{registered:true,enabled:false,unconfirmed:[]});
  for(const name of PRIVATE)assert.ok(!text.includes(`"${name}"`),name);assert.ok(!text.includes('arn:'));
  assert.equal(s.agents[0].agent,f.key.address);assert.equal(s.agents[0].state,'awaiting_approval');
 }
});
test('a session needs a fresh single-use owner signature, expires, and works for one owner only',async t=>{
 let clock=Date.now();const f=await fixture(t,{options:{now:()=>clock}});
 const [raw,auth]=await f.envelope('session',{owner:f.owner});const opened=f.service.session(f.owner,raw,auth);
 assert.match(opened.session.token,/^[a-f0-9]{64}$/);assert.equal(opened.session.expiresAt,clock+15*60_000);assert.equal(opened.agents[0].kmsKeyArn,ARN);
 assert.throws(()=>f.service.session(f.owner,raw,auth),status(401)); // replay
 const [other,wrongOp]=await f.envelope('rename',{owner:f.owner});assert.throws(()=>f.service.session(f.owner,other,wrongOp),status(403));
 const thief=ethers.Wallet.createRandom(),nonce=f.service.nonce(f.owner).nonce;
 const signature=await thief.signTypedData(DOMAIN,TYPES,{action:'session',target:f.owner,nonce,timestamp:BigInt(clock),bodyHash:ethers.keccak256(ethers.toUtf8Bytes(raw))});
 assert.throws(()=>f.service.session(f.owner,raw,JSON.stringify({nonce,timestamp:clock,signature})),status(403));
 assert.throws(()=>f.service.session(f.owner,JSON.stringify({owner:f.owner,x:1}),auth),status(400));
 const mine=JSON.stringify({session:opened.session.token}),foreign=createSessions({now:()=>clock});
 const token=foreign.open('0xother').token;assert.equal(foreign.allows(f.owner,token),false);assert.equal(foreign.allows('0xother',token),true);
 assert.equal(f.service.status(f.owner,mine).agents[0].kmsKeyArn,ARN);
 clock+=15*60_000;assert.equal(f.service.status(f.owner,mine).agents[0].kmsKeyArn,undefined);
 await assert.rejects(f.service.manage('disable',f.owner,JSON.stringify({id:f.id,owner:f.owner}),mine),status(401)); // a session never authorizes a change
 assert.ok(!JSON.stringify(f.audit).includes(opened.session.token));
 const full=createSessions({maxSessions:1});assert.ok(full.open('a'));assert.equal(full.open('b'),null);
});

// ---- read ----
const recordOf=(f,over={})=>({accountId:f.id,owner:f.owner,agent:f.key.address.toLowerCase(),kmsKeyArn:ARN,vault:null,mainAccount:f.owner,enabled:false,
 caps:{maxGrossLev:2,maxOrderUsd:9000,maxLeverageSetting:null,maxOrdersPerMin:null},dexes:['xyz'],limits:{maxGrossLev:2,maxOrderUsd:2500,maxLeverageSetting:5,maxOrdersPerMin:120,dexes:['xyz']},problem:null,signedAt:5,createdAt:null,updatedAt:null,...over});
const reads=(over={})=>({message:m})=>m.action==='read'?{ok:true,action:'read',accountId:m.accountId,record:recordOf(reads.f,over)}:{ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS};
test('read replaces the stored state with the live record, including administrator changes',async t=>{
 const over={};const f=reads.f=await fixture(t,{invoke:reads(over)});await f.send(await f.sign('register'));await f.send(await f.sign('enable'));
 const signed=await f.signRead();const r=await f.send(signed);assert.deepEqual(f.invoked.at(-1),signed);assert.equal(r.updatedAgentId,f.id);
 const {updatedAt,...registration}=f.agent().registration;
 assert.deepEqual(registration,{vault:null,mainAccount:f.owner,maxGrossLev:'2',maxOrderUsd:'2500',maxLeverageSetting:'',maxOrdersPerMin:'',dexes:['xyz'],registered:true,enabled:false,unconfirmed:[],signedAt:5,problem:null});
 await f.manage('disable'); // the administrator disabled the record, so KMS may follow without another signer signature
 over.enabled=true;await f.send(await f.signRead());assert.equal(f.agent().registration.enabled,true); // a read needs no enabled KMS key
 const vault='0x'+'33'.repeat(20);Object.assign(over,{vault,signedAt:9999999999999,problem:'invalid maxOrderUsd',caps:{maxGrossLev:-1,maxOrderUsd:1e-9},limits:null});
 await f.send(await f.signRead());const odd=f.agent().registration;
 assert.equal(odd.vault,vault);assert.equal(odd.mainAccount,null);assert.equal(odd.maxGrossLev,'');assert.equal(odd.maxOrderUsd,'');assert.equal(odd.problem,'invalid maxOrderUsd');assert.equal(odd.signedAt,9999999999999);
 Object.assign(over,{problem:null,dexes:[]});await f.send(await f.signRead());assert.match(f.agent().registration.problem,/no market is allowed/);
 over.dexes=null;await f.send(await f.signRead());assert.equal(f.agent().registration.problem,null);
});
test('a read that fails, or returns another key, changes nothing; a missing record clears the state',async t=>{
 let mode;const f=reads.f=await fixture(t,{invoke:s=>{if(s.message.action!=='read')return reads()(s);if(mode==='timeout')throw Error('timeout');if(mode==='gone')return {ok:false,reason:'no such account for this owner'};if(mode==='old')return {ok:false,reason:'unknown action'};return reads({kmsKeyArn:ARN.replace('1111','2222')})(s);}});
 await f.send(await f.sign('register'));await f.send(await f.sign('enable'));const before=f.agent().registration;
 for(const [m,code] of [['timeout',502],['old',409],['mismatch',409]]){mode=m;await assert.rejects(async()=>f.send(await f.signRead()),status(code));assert.deepEqual(f.agent().registration,before);}
 await assert.rejects(async()=>f.send(await f.sign('read',{kmsKeyArn:'',agent:ethers.ZeroAddress},ethers.Wallet.createRandom())),status(403));
 mode='gone';await f.send(await f.signRead());assert.equal(f.agent().registration,null);
});
test('the adapter accepts a read reply only for the requested record and owner',async()=>{
 const owner='0x'+'ab'.repeat(20),signed={message:{action:'read',accountId:'a',owner},signature:'0x1'};
 const run=(record,extra={})=>registrationAdapter({functionArn:FN,client:lambda(()=>payload({ok:true,action:'read',accountId:'a',record,...extra})).client}).invoke(signed);
 const record={accountId:'a',owner,enabled:true,caps:{}};assert.deepEqual((await run(record)).record,record);
 for(const bad of [undefined,{...record,accountId:'b'},{...record,owner:'0x'+'cd'.repeat(20)},{...record,enabled:'yes'},{...record,caps:null}])await assert.rejects(run(bad),e=>!(e instanceof RegistrarUnavailable));
 await assert.rejects(run(record,{action:'enable'}));
});
test('a refusal changes nothing and hides ARNs; an unavailable registrar is reported as unchanged',async t=>{
 let mode='refuse';const f=await fixture(t,{invoke:()=>{if(mode==='refuse')return {ok:false,reason:'KMS key policy is not the required one'};if(mode==='arn')return {ok:false,reason:'bad arn:aws:kms:x'};throw new RegistrarUnavailable('AccessDeniedException');}});
 await assert.rejects(async()=>f.send(await f.sign('register')),e=>e.status===409&&/key policy is not the required one/.test(e.message));
 mode='arn';await assert.rejects(async()=>f.send(await f.sign('register')),e=>e.status===409&&!/arn:/.test(e.message));
 mode='down';await assert.rejects(async()=>f.send(await f.sign('register')),e=>e.status===503&&/Nothing was changed/.test(e.message));
 assert.equal(f.agent().registration,null);
});
test('an unconfirmed register is recovered only by repeating the same values',async t=>{
 const f=await fixture(t,{invoke:(s,n)=>{if(n===1)throw Error('timeout');if(n===2)return {ok:false,reason:'accountId already registered'};if(n===3)return {ok:false,reason:'no such account for this owner'};return {ok:true,action:s.message.action,accountId:s.message.accountId,enabled:true};}});
 await assert.rejects(async()=>f.send(await f.sign('register',{maxOrderUsd:'100'})),status(502));
 assert.equal(f.agent().registration.registered,false);assert.deepEqual(f.agent().registration.unconfirmed,['register']);
 await assert.rejects(async()=>f.send(await f.sign('register',{maxOrderUsd:'200'})),e=>e.status===409&&/Repeat it/.test(e.message));
 await f.send(await f.sign('register',{maxOrderUsd:'100'}));
 assert.equal(f.agent().registration.registered,true);assert.equal(f.agent().registration.enabled,false);assert.equal(f.agent().registration.maxOrderUsd,'100');
 // "already registered" may mean another record, so only an accepted change to the record confirms it.
 assert.deepEqual(f.agent().registration.unconfirmed,['register']);assert.equal(f.audit.at(-1).result,'already_registered');
 await assert.rejects(async()=>f.send(await f.sign('enable')),e=>e.status===409&&/no such account/.test(e.message));assert.deepEqual(f.agent().registration.unconfirmed,['register']);
 await f.send(await f.sign('enable'));assert.equal(f.agent().registration.enabled,true);assert.deepEqual(f.agent().registration.unconfirmed,[]);
});
test('an unconfirmed disable stays flagged until a later enable or disable is confirmed',async t=>{
 const f=await fixture(t,{invoke:({message:m},n)=>{if(n===3)throw Error('timeout');return {ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS};}});
 await f.send(await f.sign('register'));await f.send(await f.sign('enable'));
 await assert.rejects(async()=>f.send(await f.sign('disable')),status(502));assert.deepEqual(f.agent().registration.unconfirmed,['enabled']);
 await f.send(await f.sign('disable'));assert.deepEqual(f.agent().registration.unconfirmed,[]);
});
test('without a registrar, or for a key outside the signer account, nothing is offered and no ARN is returned',async t=>{
 const off=await fixture(t,{registrar:false});assert.equal(off.service.status(off.owner).capabilities.register,false);assert.ok(!JSON.stringify(off.service.status(off.owner)).includes('arn:'));
 await assert.rejects(async()=>off.send(await off.sign('register')),status(405));
 const old=await fixture(t,{arn:ARN.replace(S,OLD)});assert.ok(!JSON.stringify(old.service.status(old.owner)).includes('arn:'));
 await assert.rejects(async()=>old.send(await old.sign('register')),status(409));assert.equal(old.invoked.length,0);
});
