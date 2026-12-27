const assert=require('node:assert/strict');
require('./worktime-hr.js');
const hr=globalThis.WorkTimeHR;
assert.equal(hr.monthDates('2028-02').length,29);
assert.deepEqual(hr.monthDates('2028-13'),[]);
assert.equal(hr.validDate('2026-02-30'),false);
assert.equal(hr.weekday('2026-12-20'),0);
assert.match(hr.consequence('verbal'),/ลายลักษณ์อักษรครั้งที่ 1/);
assert.match(hr.consequence('written2'),/ลายลักษณ์อักษรครั้งที่ 3/);
const weekly=()=>[0,6];
const swap={id:'swap',employeeId:'e1',type:'offday_change',status:'อนุมัติ',fields:{offDate:'2026-12-20',workDate:'2026-12-21'}};
assert.equal(hr.dayOff([], 'e1','2026-12-20',weekly()),true);
assert.equal(hr.swapProblem([],'e1','2026-12-20','2026-12-21',weekly),'');
assert.equal(hr.dayOff([swap],'e1','2026-12-20',weekly()),false);
assert.equal(hr.dayOff([swap],'e1','2026-12-21',weekly()),true);
assert.equal(hr.dayOff([{...swap,status:'รออนุมัติ'}],'e1','2026-12-21',weekly()),false);
assert.ok(hr.swapProblem([swap],'e1','2026-12-20','2026-12-22',weekly));
assert.ok(hr.swapProblem([],'e1','2026-12-21','2026-12-22',weekly));
const change={employee_id:'e1',request_type:'shift_change',status:'approved',fields:{effectiveMonth:'2026-12',requestedShift:'s1'}};
assert.equal(hr.shiftChange([change],'e1','2027-01-01')?.fields.requestedShift,'s1');
assert.equal(hr.shiftChange([change],'e1','2026-12-20','2026-12-15'),null);
assert.equal(hr.shiftChange([change],'e2','2027-01-01'),null);
assert.equal(hr.usedDays('2025-12-30','2026-01-02','full','2026'),2);
assert.equal(hr.usedDays('2026-12-01','2026-12-01','morning','2026'),0.5);
assert.equal(hr.usedDays('2025-01-01','2025-01-02','full','2026'),0);
assert.match(hr.disciplineDocument({name:'ทดสอบ'}, {form_data:{selection:'written1'},details:'เหตุการณ์'}),/การลงลายมือชื่อของพนักงานเป็นการยอมรับ/);
assert.match(hr.rosterDocument('2026-12',[{id:'e1',name:'<test>'}],()=>({off:true})),/class="off">Day Off/);
assert.match(hr.requestDocument({name:'<test>'},'คำขอ',{},'','รออนุมัติ','',''),/&lt;test&gt;/);
async function checkPdf(){
  const pdf=hr.makePdf([{width:2,height:2,bytes:Uint8Array.from([255,216,255,217])},{width:2,height:2,bytes:Uint8Array.from([255,216,255,217])}]);
  const bytes=Buffer.from(await pdf.arrayBuffer()),text=bytes.toString('latin1');
  assert.equal(pdf.type,'application/pdf');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text,/\/Count 2/);
  const xref=Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xref,xref+4),'xref');
  const entries=text.slice(xref).split('\n').slice(3,11);
  entries.forEach((entry,i)=>assert.equal(text.slice(Number(entry.slice(0,10)),Number(entry.slice(0,10))+String(i+1).length+6),(i+1)+' 0 obj'));
  let downloaded,clicked=false;const colors=[],ctx={scale(){},fillRect(){},fillText(){colors.push(this.fillStyle);},measureText(s){return {width:Array.from(s).length*6};}};
  const originalDocument=globalThis.document,create=URL.createObjectURL,revoke=URL.revokeObjectURL,timeout=globalThis.setTimeout;
  try{
    globalThis.document={createElement(tag){return tag==='canvas'?{getContext(){return ctx;},toDataURL(){return 'data:image/jpeg;base64,/9j/2Q==';}}:{click(){clicked=true;}};}};
    URL.createObjectURL=blob=>{downloaded=blob;return 'blob:test';};URL.revokeObjectURL=()=>{};globalThis.setTimeout=fn=>fn();
    hr.downloadPdf('ตาราง',Array.from({length:100},()=>['พนักงาน','Day Off',true]),'ตาราง',true);
    assert.ok(clicked&&downloaded);assert.ok(colors.includes('#c62828'));assert.match(Buffer.from(await downloaded.arrayBuffer()).toString('latin1'),/\/Count [2-9]/);
  }finally{globalThis.document=originalDocument;URL.createObjectURL=create;URL.revokeObjectURL=revoke;globalThis.setTimeout=timeout;}
  console.log('PASS: HR schedules, approved swaps, warnings, leave balances and PDF structure');
}
checkPdf().catch(error=>{console.error(error);process.exitCode=1;});
