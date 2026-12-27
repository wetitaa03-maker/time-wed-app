const assert=require('node:assert/strict');
require('./worktime-hr.js');
const hr=globalThis.WorkTimeHR,person={name:'พนักงานตัวอย่าง',code:'EMP001',department:'บัญชี'};
const fields={documentType:'หนังสือรับรองการทำงาน',documentCopies:'1'};
const options={documentSignoff:true,approverName:'ผู้อนุมัติตัวอย่าง'};
const body=hr.requestDocument(person,'คำขอเอกสารบริษัท',fields,'ตัวอย่าง','อนุมัติ','2026-12-26','2026-12-26',{documentType:'ประเภทเอกสาร',documentCopies:'จำนวนฉบับ'},options);
assert.match(body,/พนักงานผู้ยื่นคำขอ/);
assert.match(body,/ผู้อนุมัติ/);
assert.doesNotMatch(body,/พื้นที่ประทับตราบริษัท|dashed/);
assert.match(body,/height:30mm/);
assert.match(body,/margin-top:12mm/);
assert.match(body,/height:23mm/);
assert.doesNotMatch(hr.requestDocument(person,'คำขออื่น',{},'','รออนุมัติ','',''),/document-signoff/);
assert.match(hr.documentSignoffMarkup({name:'<test>'},'<approver>'),/&lt;test&gt;/);
let html='';
globalThis.open=()=>({document:{open(){},write(value){html=value;},close(){},querySelector(){return {addEventListener(){}};}}});
assert.equal(hr.printHtml('คำขอเอกสาร',body,()=>{},[['รายการ','ข้อมูล']],options),true);
assert.doesNotMatch(html,/พื้นที่ประทับตราบริษัท|dashed/);
assert.match(html,/พิมพ์ \/ บันทึก PDF/);
const drawn=[];
const context=new Proxy({}, {get(target,key){
  if(key==='measureText')return value=>({width:String(value).length*5});
  return (...args)=>{if(key==='fillText'||key==='strokeRect'||key==='lineTo')drawn.push([key,...args]);};
}});
globalThis.document={createElement(tag){
  if(tag==='canvas')return {getContext:()=>context,toDataURL:()=> 'data:image/jpeg;base64,/9j/2Q=='};
  return {click(){}};
}};
const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalTimeout=globalThis.setTimeout;
URL.createObjectURL=()=> 'blob:test';URL.revokeObjectURL=()=>{};globalThis.setTimeout=()=>{};
hr.downloadPdf('คำขอเอกสาร',hr.requestRows(person,fields,'ตัวอย่าง','อนุมัติ','',''),'test',false,{...options,requesterName:person.name});
URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;globalThis.setTimeout=originalTimeout;
assert(!drawn.some(([method,value])=>method==='fillText'&&value==='พื้นที่ประทับตราบริษัท'));
assert(drawn.some(([method,value])=>method==='fillText'&&value==='ผู้อนุมัติ'));
assert(!drawn.some(([method])=>method==='strokeRect'));
if(process.argv.includes('--preview')){
  const fs=require('node:fs');fs.mkdirSync('tmp/pdfs',{recursive:true});fs.writeFileSync('tmp/pdfs/document-preview.html',html);
}
console.log('PASS: document print signatures, spacing, stamp and unchanged other requests');
