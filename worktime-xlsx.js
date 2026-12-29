/* Read WorkTime Excel templates locally in modern browsers. */
(function(root){
  'use strict';
  const decoder=new TextDecoder('utf-8');
  const maxPart=32*1024*1024;
  function entries(buffer){
    const bytes=new Uint8Array(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);
    let end=-1;
    for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){
      if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break;}
    }
    if(end<0)throw Error('ไฟล์นี้ไม่ใช่ .xlsx ที่อ่านได้');
    const count=u16(end+10),parts=new Map();let p=u32(end+16);
    for(let i=0;i<count;i++){
      if(p+46>bytes.length||u32(p)!==0x02014b50)throw Error('โครงสร้างไฟล์ Excel ไม่สมบูรณ์');
      const nameLength=u16(p+28),extra=u16(p+30),comment=u16(p+32),next=p+46+nameLength+extra+comment;
      if(next>bytes.length)throw Error('โครงสร้างไฟล์ Excel ไม่สมบูรณ์');
      const name=decoder.decode(bytes.subarray(p+46,p+46+nameLength));
      parts.set(name,{method:u16(p+10),flags:u16(p+8),compressed:u32(p+20),size:u32(p+24),offset:u32(p+42)});
      p=next;
    }
    return {bytes,view,parts};
  }
  async function readZipPart(zip,name){
    const part=zip.parts.get(name);
    if(!part)return null;
    if(part.size>maxPart||part.flags&1)throw Error('ไฟล์ Excel มีขนาดหรือรูปแบบที่ไม่รองรับ');
    const p=part.offset;
    if(p+30>zip.bytes.length||zip.view.getUint32(p,true)!==0x04034b50)throw Error('ไฟล์ Excel ไม่สมบูรณ์');
    const start=p+30+zip.view.getUint16(p+26,true)+zip.view.getUint16(p+28,true),end=start+part.compressed;
    if(end>zip.bytes.length)throw Error('ไฟล์ Excel ไม่สมบูรณ์');
    const data=zip.bytes.subarray(start,end);
    if(part.method===0)return decoder.decode(data);
    if(part.method!==8)throw Error('รูปแบบการบีบอัด Excel ไม่รองรับ');
    let stream;
    try{stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}
    catch{const error=Error('เบราว์เซอร์นี้ยังไม่รองรับการอ่าน .xlsx โดยตรง');error.code='XLSX_UNSUPPORTED';throw error;}
    const reader=stream.getReader(),chunks=[];let size=0;
    try{
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxPart){await reader.cancel();throw Error('ชีต Excel มีขนาดใหญ่เกินไป');}chunks.push(value);}
    }finally{reader.releaseLock();}
    const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
    return decoder.decode(result);
  }
  function xmlDocument(text){
    if(!text)throw Error('ไม่พบข้อมูลที่ต้องใช้ในไฟล์ Excel');
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)throw Error('อ่านข้อมูลในไฟล์ Excel ไม่สำเร็จ');
    return doc;
  }
  const nodes=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag));
  const textParts=node=>nodes(node,'t').map(n=>n.textContent||'').join('');
  function columnIndex(ref){
    const letters=/^([A-Z]+)\d+$/i.exec(ref||'')?.[1];if(!letters)return -1;
    let n=0;for(const letter of letters.toUpperCase())n=n*26+letter.charCodeAt(0)-64;return n-1;
  }
  async function readXlsx(buffer,sheetName,columns=6){
    const zip=entries(buffer),workbook=xmlDocument(await readZipPart(zip,'xl/workbook.xml'));
    const sheet=sheetName?nodes(workbook,'sheet').find(n=>n.getAttribute('name')===sheetName):nodes(workbook,'sheet')[0];
    if(!sheet)throw Error('ไม่พบชีต '+sheetName+' กรุณาใช้แบบฟอร์มล่าสุด');
    const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
    const rels=xmlDocument(await readZipPart(zip,'xl/_rels/workbook.xml.rels'));
    const relation=nodes(rels,'Relationship').find(n=>n.getAttribute('Id')===id&&n.getAttribute('TargetMode')!=='External');
    if(!relation)throw Error('ไม่พบข้อมูลชีต Excel');
    const target=new URL(relation.getAttribute('Target'), 'https://worktime.invalid/xl/workbook.xml').pathname.slice(1);
    const sharedText=await readZipPart(zip,'xl/sharedStrings.xml');
    const shared=sharedText?nodes(xmlDocument(sharedText),'si').map(textParts):[];
    const doc=xmlDocument(await readZipPart(zip,target)),rows=[];
    for(const row of nodes(doc,'row')){
      const rowNumber=Number(row.getAttribute('r'))||rows.length+1,cells=nodes(row,'c');
      const values=[];
      for(const cell of cells){
        const col=columnIndex(cell.getAttribute('r'));if(col<0||col>=columns)continue;
        const type=cell.getAttribute('t'),value=nodes(cell,'v')[0]?.textContent||'';
        values[col]=type==='s'?(shared[Number(value)]??''):type==='inlineStr'?textParts(cell):value;
        if(columns===6&&col===4&&type!=='s'&&type!=='inlineStr'&&/^\d+(\.\d+)?$/.test(values[col])){
          const serial=Number(values[col]);
          if(serial>=20000&&serial<=100000)values[col]=new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000).toISOString().slice(0,7);
        }
      }
      if(!values.some(v=>String(v??'').trim()))continue;
      if(rowNumber>501)throw Error('นำเข้าได้ไม่เกิน 500 รายการต่อครั้ง');
      while(rows.length<rowNumber)rows.push([]);
      rows[rowNumber-1]=Array.from({length:columns},(_,i)=>values[i]??'');
    }
    return rows;
  }
  let legacyPromise;
  function loadLegacy(){
    if(root.XLSX)return Promise.resolve(root.XLSX);
    if(!legacyPromise)legacyPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      const fail=()=>{clearTimeout(timer);script.remove();legacyPromise=null;reject(Error('ตัวอ่าน Excel เพิ่มเติมโหลดไม่สำเร็จ กรุณาบันทึกไฟล์เป็น .xlsx แล้วลองอีกครั้ง'));};
      const timer=setTimeout(fail,15000);
      script.onload=()=>{clearTimeout(timer);if(root.XLSX)resolve(root.XLSX);else fail();};
      script.onerror=fail;document.head.append(script);
    });
    return legacyPromise;
  }
  async function readRows(file,sheetName='รายการ',columns=6){
    const buffer=await file.arrayBuffer();
    if(!String(file.name||'').toLowerCase().endsWith('.xls')){
      try{return await readXlsx(buffer,sheetName,columns);}
      catch(error){if(error.code!=='XLSX_UNSUPPORTED')throw error;}
    }
    const xlsx=await loadLegacy(),book=xlsx.read(buffer,{type:'array'}),sheet=book.Sheets[sheetName||book.SheetNames[0]];
    if(!sheet)throw Error('ไม่พบชีต '+sheetName+' กรุณาใช้แบบฟอร์มล่าสุด');
    return xlsx.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false,blankrows:true});
  }
  root.WorkTimeXlsx={readRows,readZipPart,entries};
})(globalThis);
