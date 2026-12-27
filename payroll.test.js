const assert=require('node:assert/strict');
require('./worktime-payroll.js');
const p=globalThis.WorkTimePayroll;
const people=[{id:'e1',code:'0012',name:'พนักงานทดสอบ'}];
let id=0;
const parse=rows=>p.parseRows([p.headers,...rows],people,()=>String(++id));
const [income,deduction]=parse([
  ['0012','เงินได้เพิ่ม','เบี้ยขยัน','500','2026-12','ใช่'],
  ['0012','เงินหัก','ประกันสังคม','300','2026-12','ไม่ใช่']
]);
assert.equal(income.employeeId,'e1');
assert.equal(p.applies(income,'2027-01'),true);
assert.equal(p.applies(deduction,'2027-01'),false);
assert.equal(p.applies(income,'2026-11'),false);
assert.deepEqual(p.totals(20000,[{amount:100}],[income,deduction]),{gross:20600,deductions:300,net:20300});
assert.throws(()=>parse([['0012','เงินหัก','เบี้ยขยัน','500','2026-12','ใช่']]),/แถว 2/);
assert.throws(()=>parse([['0012','เงินได้เพิ่ม','ชื่อที่พิมพ์เอง','500','2026-12','ใช่']]),/แถว 2/);
assert.throws(()=>parse([['0012','เงินได้เพิ่ม','เบี้ยขยัน','0','2026-12','ใช่']]),/แถว 2/);
assert.throws(()=>parse([['0012','เงินได้เพิ่ม','เบี้ยขยัน','500','2026-13','ใช่']]),/แถว 2/);
assert.throws(()=>parse([['0000','เงินได้เพิ่ม','เบี้ยขยัน','500','2026-12','ใช่']]),/แถว 2/);
assert.throws(()=>parse([[],['0012','เงินได้เพิ่ม','ผิด','500','2026-12','ใช่']]),/แถว 3/);
const bytes=Buffer.from(p.templateBytes()),files={};
let pos=0;
while(bytes.readUInt32LE(pos)===0x04034b50){
  const size=bytes.readUInt32LE(pos+18),nameSize=bytes.readUInt16LE(pos+26),extra=bytes.readUInt16LE(pos+28);
  const name=bytes.toString('utf8',pos+30,pos+30+nameSize),start=pos+30+nameSize+extra;
  files[name]=bytes.toString('utf8',start,start+size);pos=start+size;
}
assert.equal(bytes.readUInt32LE(pos),0x02014b50);
assert.match(files['xl/worksheets/sheet1.xml'],/sqref="C2:C501"/);
assert.match(files['xl/worksheets/sheet1.xml'],/IncomeItems/);
assert.match(files['xl/worksheets/sheet1.xml'],/DeductionItems/);
assert.match(files['xl/workbook.xml'],/name="IncomeItems"/);
assert.match(files['xl/worksheets/sheet3.xml'],/เบี้ยขยัน/);
assert.match(files['xl/worksheets/sheet3.xml'],/ประกันสังคม/);
assert.match(files['xl/worksheets/sheet2.xml'],/สำหรับ HR ใช้ตั้งค่าเงินได้เพิ่มและเงินหักของพนักงานใหม่/);
assert.match(files['xl/worksheets/sheet1.xml'],/sqref="B2:B501"/);
assert.match(files['xl/worksheets/sheet1.xml'],/showErrorMessage="1"/);
for(const name of [...p.catalog.income,...p.catalog.deduction])assert.ok(files['xl/worksheets/sheet3.xml'].includes(name));
for(const [category,names] of Object.entries(p.catalog))for(const name of names)assert.equal(p.validItem(category,name),true);
// The download must work even when the external Excel reader is unavailable.
const originalDocument=globalThis.document,originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
let downloadedBlob,clicked=false;
try {
  URL.createObjectURL=blob=>{downloadedBlob=blob;return 'blob:test';};
  URL.revokeObjectURL=()=>{};
  globalThis.document={createElement:()=>({click:()=>{clicked=true;}})};
  p.downloadTemplate();
  assert.equal(clicked,true);
  assert.equal(downloadedBlob.type,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
} finally {
  globalThis.document=originalDocument;URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
}
console.log('PASS: payroll catalog, Excel dropdowns, import validation and slip totals');
