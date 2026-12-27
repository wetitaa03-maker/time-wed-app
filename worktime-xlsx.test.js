const assert=require('node:assert/strict');
const {deflateRawSync}=require('node:zlib');
require('./worktime-payroll.js');
require('./worktime-xlsx.js');

function compressedZip(files){
  const table=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  const local=[],central=[];let offset=0;
  for(const [path,text] of Object.entries(files)){
    const name=Buffer.from(path),data=Buffer.from(text),compressed=deflateRawSync(data);
    let crc=0xffffffff;for(const b of data)crc=table[(crc^b)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
    const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(8,8);header.writeUInt32LE(crc,14);header.writeUInt32LE(compressed.length,18);header.writeUInt32LE(data.length,22);header.writeUInt16LE(name.length,26);
    const entry=Buffer.alloc(46);entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(8,10);entry.writeUInt32LE(crc,16);entry.writeUInt32LE(compressed.length,20);entry.writeUInt32LE(data.length,24);entry.writeUInt16LE(name.length,28);entry.writeUInt32LE(offset,42);
    local.push(header,name,compressed);central.push(entry,name);offset+=header.length+name.length+compressed.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}
async function makeFixture(){
  const x=globalThis.WorkTimeXlsx,original=x.entries(WorkTimePayroll.templateBytes()),files={};
  for(const name of original.parts.keys())files[name]=await x.readZipPart(original,name);
  const inline=(ref,value)=>'<c r="'+ref+'" t="inlineStr"><is><t>'+value+'</t></is></c>';
  const row='<row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" t="s"><v>1</v></c><c r="C2" t="s"><v>2</v></c><c r="D2"><v>500</v></c>'+inline('E2','2026-12')+inline('F2','ใช่')+'</row>';
  files['xl/worksheets/sheet1.xml']=files['xl/worksheets/sheet1.xml'].replace('</sheetData>',row+'</sheetData>');
  files['xl/sharedStrings.xml']='<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>0012</t></si><si><t>เงินได้เพิ่ม</t></si><si><r><t>เบี้ย</t></r><r><t>ขยัน</t></r></si></sst>';
  return compressedZip(files);
}
async function test(){
  const bytes=await makeFixture(),zip=WorkTimeXlsx.entries(bytes);
  assert.match(await WorkTimeXlsx.readZipPart(zip,'xl/sharedStrings.xml'),/เบี้ย/);
  assert.match(await WorkTimeXlsx.readZipPart(zip,'xl/worksheets/sheet1.xml'),/A2/);
  assert.equal(await WorkTimeXlsx.readZipPart(zip,'missing.xml'),null);
  assert.throws(()=>WorkTimeXlsx.entries(new Uint8Array([1,2,3])),/xlsx/);
  const previous=globalThis.XLSX;
  globalThis.XLSX={read:()=>({Sheets:{รายการ:'sheet'}}),utils:{sheet_to_json:()=>[['test']]}};
  assert.deepEqual(await WorkTimeXlsx.readRows({name:'old.xls',arrayBuffer:async()=>new ArrayBuffer(0)}),[['test']]);
  globalThis.XLSX=previous;
  console.log('PASS: compressed Excel parts, shared strings and legacy reader fallback');
}
module.exports={makeFixture};
if(require.main===module)test().catch(error=>{console.error(error);process.exitCode=1;});
