// V1.5 P0 offline feasibility test. Synthetic data only; no networking or production key.
import { webcrypto } from 'node:crypto';
import assert from 'node:assert/strict';
const {subtle}=webcrypto;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const key=await subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const other=await subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const contexts={a:['test','assets','demo-001','serial'],b:['test','assets','demo-002','serial']};
const aad=(context,version=1)=>enc.encode(JSON.stringify([version,...context]));
const used=new Set();
async function seal(value,context){
 const nonce=webcrypto.getRandomValues(new Uint8Array(12));
 const hex=Buffer.from(nonce).toString('hex'); if(used.has(hex))throw Error('nonce collision');used.add(hex);
 const cipher=await subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:aad(context),tagLength:128},key,enc.encode(JSON.stringify(value)));
 return {v:1,iv:Buffer.from(nonce).toString('base64'),ct:Buffer.from(cipher).toString('base64')};
}
async function unseal(box,context,k=key){
 if(box.v!==1)throw Error('unsupported version');
 return JSON.parse(dec.decode(await subtle.decrypt({name:'AES-GCM',iv:Buffer.from(box.iv,'base64'),additionalData:aad(context,box.v),tagLength:128},k,Buffer.from(box.ct,'base64'))));
}
const tests=[];
async function test(name,fn){try{await fn();tests.push({name,pass:true})}catch(e){tests.push({name,pass:false,error:e.message})}}
const sample='測試設備－序號 A-001 🧪';
const box=await seal(sample,contexts.a);
await test('繁中、英文、數字及 Emoji 無損還原',async()=>assert.equal(await unseal(box,contexts.a),sample));
await test('空字串',async()=>assert.equal(await unseal(await seal('',contexts.a),contexts.a),''));
await test('null、數字、布林',async()=>{for(const v of [null,0,123,false,true])assert.deepEqual(await unseal(await seal(v,contexts.a),contexts.a),v)});
await test('物件、陣列與換行',async()=>{const v={memo:'測試\n第二行',arr:['A',null,42]};assert.deepEqual(await unseal(await seal(v,contexts.a),contexts.a),v)});
await test('相同明文使用不同 nonce 及密文',async()=>{const b=await seal(sample,contexts.a);assert.notEqual(b.iv,box.iv);assert.notEqual(b.ct,box.ct)});
await test('錯誤金鑰拒絕',async()=>assert.rejects(unseal(box,contexts.a,other)));
await test('密文被竄改拒絕',async()=>{const b=Buffer.from(box.ct,'base64');b[0]^=1;await assert.rejects(unseal({...box,ct:b.toString('base64')},contexts.a))});
await test('nonce 被竄改拒絕',async()=>{const b=Buffer.from(box.iv,'base64');b[0]^=1;await assert.rejects(unseal({...box,iv:b.toString('base64')},contexts.a))});
await test('移至不同文件拒絕',async()=>assert.rejects(unseal(box,contexts.b)));
await test('移至不同欄位拒絕',async()=>assert.rejects(unseal(box,['test','assets','demo-001','memo'])));
await test('未知版本拒絕',async()=>assert.rejects(unseal({...box,v:2},contexts.a)));
await test('加密失敗不寫入（本機模擬）',async()=>{const db=[];async function write(value,sealer){const result=await sealer(value,contexts.a);db.push(result)}await assert.rejects(write(sample,async()=>{throw Error('simulated failure')}));assert.equal(db.length,0);await write(sample,seal);assert.equal(db.length,1);assert.deepEqual(Object.keys(db[0]).sort(),['ct','iv','v']);assert.equal(await unseal(db[0],contexts.a),sample)});
await test('1000 次測試 nonce 不重複',async()=>{const ivs=new Set();for(let i=0;i<1000;i++){const b=await seal(sample,contexts.a);assert(!ivs.has(b.iv));ivs.add(b.iv)}assert.equal(ivs.size,1000)});
console.log(JSON.stringify({runtime:process.version,passed:tests.filter(t=>t.pass).length,total:tests.length,tests,example:{plaintextUtf8Bytes:enc.encode(sample).length,encryptedEnvelopeJsonBytes:enc.encode(JSON.stringify(box)).length},firestoreReads:0,firestoreWrites:0},null,2));
if(tests.some(t=>!t.pass))process.exitCode=1;
