import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPublicKey,randomBytes} from 'node:crypto';
import {ethers} from 'ethers';
import {createService,DOMAIN,TYPES} from '../src/service.js';
import {keyPolicy,kmsTarget,lifecycleRoleFor} from '../src/kms.js';
import {REGISTRATION_DOMAIN,REGISTRATION_TYPES,RegistrarUnavailable,registrationAdapter} from '../src/registration.js';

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
async function fixture(t,{arn=ARN,invoke,registrar=true}={}){
 const dir=mkdtempSync(join(tmpdir(),'x1-reg-')),wallet=ethers.Wallet.createRandom(),key=ethers.Wallet.createRandom(),owner=wallet.address.toLowerCase();
 const pub=ethers.SigningKey.computePublicKey(key.privateKey,false).slice(4),b64=h=>Buffer.from(h,'hex').toString('base64url');
 const spki=createPublicKey({key:{kty:'EC',crv:'secp256k1',x:b64(pub.slice(0,64)),y:b64(pub.slice(64))},format:'jwk'}).export({type:'spki',format:'der'});
 const invoked=[],audit=[];
 const reply=invoke??(({message:m})=>({ok:true,action:m.action,accountId:m.accountId,enabled:m.action==='enable',limits:LIMITS}));
 const service=createService({file:join(dir,'k.sqlite'),audit:e=>audit.push(e),registrar:registrar?{invoke:async s=>{invoked.push(s);return reply(s,invoked.length);}}:null,
  kms:{create:async()=>({arn}),publicKey:async()=>({spki,spec:'ECC_SECG_P256K1',usage:'SIGN_VERIFY'}),disable:async()=>{},enable:async()=>{}}});
 t.after(()=>{service.close();rmSync(dir,{recursive:true,force:true});});
 async function envelope(action,body){const raw=JSON.stringify(body),nonce=service.nonce(owner).nonce,timestamp=Date.now();
  const signature=await wallet.signTypedData(DOMAIN,TYPES,{action,target:owner,nonce,timestamp:BigInt(timestamp),bodyHash:ethers.keccak256(ethers.toUtf8Bytes(raw))});return [raw,JSON.stringify({nonce,timestamp,signature})];}
 const id=(await service.create(owner,...await envelope('create',{owner,name:'K',days:30}))).createdAgentId;
 const sign=async(action,over={},signer=wallet)=>{const message={action,owner,accountId:id,kmsKeyArn:arn,agent:key.address,vault:ethers.ZeroAddress,mainAccount:owner,maxGrossLev:'',maxOrderUsd:'',maxLeverageSetting:'',maxOrdersPerMin:'',dexes:[],nonce:randomBytes(16).toString('hex'),timestamp:Date.now(),...over};
  return {message,signature:await signer.signTypedData(REGISTRATION_DOMAIN,REGISTRATION_TYPES,message)};};
 const send=signed=>service.registration(owner,JSON.stringify(signed));
 const manage=async op=>service.manage(op,owner,...await envelope(op,{id,owner}));
 return {service,owner,id,sign,send,manage,invoked,audit,agent:()=>service.status(owner).agents[0]};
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
test('enable and register need an enabled KMS key; disable always goes through',async t=>{
 const f=await fixture(t);await f.send(await f.sign('register'));await f.send(await f.sign('enable'));
 await f.manage('disable');assert.equal(f.agent().state,'disabled');assert.equal(f.agent().registration.enabled,true); // visible until the owner signs the second step
 await assert.rejects(async()=>f.send(await f.sign('enable')),status(409));
 await f.send(await f.sign('disable'));assert.equal(f.agent().registration.enabled,false);
 await f.manage('enable');await f.send(await f.sign('enable'));assert.equal(f.agent().registration.enabled,true);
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
