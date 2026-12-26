/* Shared scheduling and printable HR documents for both WorkTime modes. */
(function (root) {
  'use strict';
  const weekdays = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
  const warningTypes = {
    verbal: 'เตือนด้วยวาจา', written1: 'ลายลักษณ์อักษรครั้งที่ 1',
    written2: 'ลายลักษณ์อักษรครั้งที่ 2', written3: 'ลายลักษณ์อักษรครั้งที่ 3',
    suspension: 'พักงาน', termination: 'พ้นสภาพ'
  };
  const leaveTypes = ['ลากิจ (รับค่าจ้าง)','ลากิจ (ไม่รับค่าจ้าง)','ลาป่วย (มีใบรับรองแพทย์)','ลาป่วย (ไม่มีใบรับรองแพทย์)','ลาพักร้อน','ลาทหาร','ลาคลอด','ลาทำหมัน','ลาวันเกิด','ลาตรวจสุขภาพประจำปี','ลาดูแลบุตร','ลาฉุกเฉิน'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value+'T12:00:00Z')) && new Date(value+'T12:00:00Z').toISOString().slice(0,10) === value;
  const weekday = date => validDate(date) ? new Date(date+'T12:00:00Z').getUTCDay() : -1;
  const monthDates = month => {
    if (!/^\d{4}-\d{2}$/.test(month || '') || !validDate(month+'-01')) return [];
    const [y,m] = month.split('-').map(Number), count = new Date(Date.UTC(y,m,0)).getUTCDate();
    return Array.from({length:count}, (_,i) => `${month}-${String(i+1).padStart(2,'0')}`);
  };
  const typeLabel = value => warningTypes[value] || ({warning:'หนังสือเตือน',written:'ลายลักษณ์อักษร',final_written:'ลายลักษณ์อักษรขั้นสุดท้าย',other:'การลงโทษอื่น'})[value] || value || '—';
  const nextWarning = value => {
    const keys = Object.keys(warningTypes), next = keys[keys.indexOf(value)+1];
    return value === 'termination' || !next ? 'ไม่มีขั้นถัดไปที่ระบุ' : warningTypes[next];
  };
  const consequence = value => value === 'termination' ? 'ไม่มีขั้นถัดไปที่ระบุ' : `หากมีการกระทำผิดซ้ำ อาจพิจารณา ${nextWarning(value)} ตามระเบียบของบริษัท`;
  const acknowledgment = 'การลงลายมือชื่อของพนักงานเป็นการยอมรับข้อกล่าวหาหรือข้อเท็จจริงที่ระบุในเอกสารฉบับนี้';
  const daysOffMarkup = (name, selected=[]) => `<fieldset class="hr-days-off"><legend>วันหยุดประจำสัปดาห์</legend>${weekdays.map((d,i)=>`<label><input type="checkbox" name="${escape(name)}" value="${i}" ${selected.map(String).includes(String(i))?'checked':''}> ${d}</label>`).join('')}</fieldset>`;
  const requestType = row => row.request_type || row.type;
  const approved = row => row.status === 'approved' || row.status === 'อนุมัติ';
  const employeeId = row => row.employee_id || row.employeeId;
  const fieldsOf = row => row.fields || {};
  const newest = rows => rows.slice().sort((a,b)=>String(b.reviewed_at||b.reviewedAt||b.created_at||b.createdAt||'').localeCompare(String(a.reviewed_at||a.reviewedAt||a.created_at||a.createdAt||'')));
  function shiftChange(rows, id, date, baseFrom='') {
    const baseDate=String(baseFrom).length===7?baseFrom+'-01':String(baseFrom);
    return newest(rows.filter(row=>approved(row)&&employeeId(row)===id&&requestType(row)==='shift_change'&&/^\d{4}-\d{2}$/.test(fieldsOf(row).effectiveMonth||'')&&fieldsOf(row).requestedShift&&fieldsOf(row).effectiveMonth+'-01'<=date&&fieldsOf(row).effectiveMonth+'-01'>=baseDate))
      .sort((a,b)=>String(fieldsOf(b).effectiveMonth).localeCompare(String(fieldsOf(a).effectiveMonth)))[0] || null;
  }
  function dayOff(rows, id, date, weekly=[]) {
    const swaps = newest(rows.filter(row=>approved(row)&&employeeId(row)===id&&requestType(row)==='offday_change'&&validDate(fieldsOf(row).offDate)&&validDate(fieldsOf(row).workDate)));
    const change = swaps.find(row=>fieldsOf(row).offDate===date||fieldsOf(row).workDate===date);
    if (change) return fieldsOf(change).workDate===date;
    return weekly.map(Number).includes(weekday(date));
  }
  function swapProblem(rows,id,offDate,workDate,weeklyForDate) {
    if (!validDate(offDate)||!validDate(workDate)||offDate===workDate) return 'กรุณาเลือกวันหยุดเดิมและวันทำงานใหม่ที่ต่างกัน';
    if (!dayOff(rows,id,offDate,weeklyForDate(offDate))) return 'วันที่หยุดเดิมต้องเป็นวันหยุดตามตาราง';
    if (dayOff(rows,id,workDate,weeklyForDate(workDate))) return 'วันที่ต้องการหยุดต้องเป็นวันทำงานตามตาราง';
    if (rows.some(row=>employeeId(row)===id&&requestType(row)==='offday_change'&&row.status!=='rejected'&&row.status!=='ไม่อนุมัติ'&&[fieldsOf(row).offDate,fieldsOf(row).workDate].some(d=>d===offDate||d===workDate))) return 'วันที่เลือกซ้ำกับคำขอสลับวันหยุดเดิม';
    return '';
  }
  function makePdf(images) {
    const encoder=new TextEncoder(),parts=[],offsets=[0];let size=0;
    const append=value=>{const bytes=typeof value==='string'?encoder.encode(value):value;parts.push(bytes);size+=bytes.length;};
    const object=(id,write)=>{offsets[id]=size;append(id+' 0 obj\n');write();append('\nendobj\n');};
    append('%PDF-1.4\n');
    object(1,()=>append('<< /Type /Catalog /Pages 2 0 R >>'));
    object(2,()=>append('<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>'));
    images.forEach((img,i)=>{
      const page=3+i*3,image=page+1,content=page+2,w=img.pageWidth||595.28,h=img.pageHeight||841.89,draw='q '+w+' 0 0 '+h+' 0 0 cm /Im0 Do Q\n';
      object(page,()=>append('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+image+' 0 R >> >> /Contents '+content+' 0 R >>'));
      object(image,()=>{append('<< /Type /XObject /Subtype /Image /Width '+img.width+' /Height '+img.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+img.bytes.length+' >>\nstream\n');append(img.bytes);append('\nendstream');});
      object(content,()=>append('<< /Length '+encoder.encode(draw).length+' >>\nstream\n'+draw+'endstream'));
    });
    const xref=size;append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
    for(let i=1;i<offsets.length;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
    append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
    return new Blob(parts,{type:'application/pdf'});
  }
  function downloadPdf(title,rows,filename,compact=false,options={}) {
    const images=[],width=1190,height=1684;let canvas,ctx,y;
    function start(){
      canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;ctx=canvas.getContext('2d');ctx.scale(2,2);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,595,842);ctx.fillStyle='#18334e';ctx.font='bold 17px "Leelawadee UI", Tahoma, sans-serif';ctx.fillText('บริษัท วันดี ออนไลน์ จำกัด',40,43);
      ctx.font='bold 14px "Leelawadee UI", Tahoma, sans-serif';ctx.fillText(title,40,67);ctx.fillStyle='#a7b3c2';ctx.fillRect(40,79,515,1);y=99;
    }
    function finish(){
      const encoded=canvas.toDataURL('image/jpeg',0.92).split(',')[1],raw=atob(encoded),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
      images.push({width,height,bytes});
    }
    function wrap(value,max){
      const result=[];
      for(const paragraph of String(value??'—').split('\n')){
        const segments=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('th',{granularity:'word'}).segment(paragraph)].map(s=>s.segment):Array.from(paragraph);
        let line='';
        for(const segment of segments){
          if(ctx.measureText(line+segment).width<=max){line+=segment;continue;}
          if(line){result.push(line);line='';}
          for(const char of Array.from(segment)){if(line&&ctx.measureText(line+char).width>max){result.push(line);line='';}line+=char;}
        }
        result.push(line);
      }
      return result;
    }
    start();
    for(const row of rows){
      ctx.font='bold 10px "Leelawadee UI", Tahoma, sans-serif';
      const label=String(row[0]||''),value=String(row[1]??'—'),red=Boolean(row[2]);
      if(compact){
        const labels=wrap(label,250);ctx.font='10px "Leelawadee UI", Tahoma, sans-serif';const values=wrap(value,255),lines=Math.max(labels.length,values.length);
        if(y+lines*14+8>802){finish();start();ctx.font='10px "Leelawadee UI", Tahoma, sans-serif';}
        for(let i=0;i<lines;i++){ctx.fillStyle='#40556c';ctx.fillText(labels[i]||'',40,y);ctx.fillStyle=red?'#c62828':'#18263a';ctx.fillText(values[i]||'',300,y);y+=14;}
        ctx.fillStyle='#dce3eb';ctx.fillRect(40,y-4,515,0.5);y+=5;continue;
      }
      if(y+34>802){finish();start();ctx.font='bold 10px "Leelawadee UI", Tahoma, sans-serif';}
      ctx.fillStyle='#40556c';ctx.fillText(label,40,y);y+=16;
      ctx.font='11px "Leelawadee UI", Tahoma, sans-serif';
      for(const line of wrap(value,515)){
        if(y+16>802){finish();start();ctx.font='11px "Leelawadee UI", Tahoma, sans-serif';}
        ctx.fillStyle=red?'#c62828':'#18263a';ctx.fillText(line,40,y);y+=16;
      }
      ctx.fillStyle='#dce3eb';ctx.fillRect(40,y,515,0.5);y+=12;
    }
    if(options.documentSignoff){
      if(y+280>802){finish();start();}
      const top=y+24;
      ctx.font='11px "Leelawadee UI", Tahoma, sans-serif';ctx.fillStyle='#18263a';ctx.strokeStyle='#53657b';
      const boxes=[[40,'พนักงานผู้ยื่นคำขอ',options.requesterName],[310,'ผู้อนุมัติ',options.approverName]];
      for(const [x,role,name] of boxes){
        ctx.beginPath();ctx.moveTo(x,top+65);ctx.lineTo(x+235,top+65);ctx.stroke();
        const center=x+117.5;ctx.textAlign='center';
        ctx.fillText('ลงลายมือชื่อ',center,top+80);
        ctx.fillText('('+(name||'........................................')+')',center,top+95);
        ctx.fillText(role,center,top+110);
        ctx.fillText('วันที่ ____ / ____ / ______',center,top+125);
      }
      ctx.textAlign='left';
    }
    finish();
    const url=URL.createObjectURL(makePdf(images)),link=document.createElement('a');
    link.href=url;link.download=(filename||title).replace(/[\\/:*?"<>|]/g,'_')+'.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function rosterPdf(month,people,getDay) {
    const rows=[];
    for(const date of monthDates(month))for(const person of people){const day=getDay(person,date);rows.push([date+' · '+person.name,day.off?'Day Off':day.label,day.off]);}
    downloadPdf('ตารางกะและวันหยุด · '+month,rows,'ตารางกะและวันหยุด_'+month,true);
  }
  function requestRows(person,fields,details,status,created,reviewed,labels={}) {
    return [['พนักงาน',person.name],['รหัสพนักงาน',person.code],['แผนก',person.department],['วันที่ยื่น',created],['สถานะ',status],...Object.entries(fields||{}).filter(([,v])=>v!==''&&v!=null).map(([k,v])=>[labels[k]||k,v]),['รายละเอียดเพิ่มเติม',details],['ผลพิจารณา',reviewed]];
  }
  function disciplineRows(person,record) {
    const f=record.form_data||{};
    return [['พนักงาน',person.name],['รหัสพนักงาน',person.code],['ตำแหน่ง',person.position],['แผนก',person.department],['วันที่ออกเอกสาร',record.incident_date],['ประเภทการเตือน',typeLabel(f.selection||record.record_type)],['โทษสถานใด?',f.severity],['รายละเอียดเหตุการณ์',record.details],['ข้อบังคับหรือระเบียบที่เกี่ยวข้อง',f.regulation],['หากมีการกระทำผิดซ้ำ',record.action_taken],['ลายเซ็นพนักงาน',person.name+'\n____________________'],['ลายเซ็นผู้ออกใบเตือน',(f.issuer||'')+'\n____________________'],['ลายเซ็นผู้บังคับบัญชา',(f.supervisor||'')+'\n____________________'],['ลายเซ็นผู้จัดการทั่วไป',(f.generalManager||'')+'\n____________________'],['ข้อความรับทราบ',acknowledgment]];
  }
  function printHtml(title, body, onBlocked, pdfRows, pdfOptions={}) {
    const win = root.open('', '_blank');
    if (!win) { if(onBlocked) onBlocked(); return false; }
    win.document.open();
    win.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escape(title)}</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:"Noto Sans Thai","Leelawadee UI",Tahoma,sans-serif;color:#18263a;font-size:11pt;line-height:1.45}h1,h2{text-align:center;margin:5px 0}h1{font-size:17pt}h2{font-size:15pt}table{width:100%;border-collapse:collapse;margin:12px 0;table-layout:fixed}th,td{border:1px solid #a7b3c2;padding:5px;vertical-align:top;overflow-wrap:anywhere}th{background:#edf2f7;text-align:left}.off{color:#c62828;font-weight:700}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:30px;text-align:center;break-inside:avoid}.signatures div{border-top:1px solid #53657b;padding-top:5px}.no-print{text-align:center;margin:15px}@media print{.no-print{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}tr{break-inside:avoid}thead{display:table-header-group}}</style></head><body>${body}<div class="no-print"><button onclick="window.print()">พิมพ์ / บันทึก PDF</button>${pdfRows?'<button data-download-pdf>ดาวน์โหลด PDF</button>':''}</div></body></html>`);
    if(pdfRows)win.document.querySelector('[data-download-pdf]').addEventListener('click',()=>downloadPdf(title,pdfRows,title,false,pdfOptions));
    win.onload = () => win.print();
    win.document.close();
    return true;
  }
  function rosterDocument(month, people, getDay) {
    const dates = monthDates(month);
    return `<h1>ตารางกะและวันหยุดพนักงาน</h1><h2>เดือน ${escape(month)}</h2><table><thead><tr><th style="width:16%">วันที่</th><th style="width:30%">พนักงาน</th><th>กะ / เวลา</th></tr></thead><tbody>${dates.map(date=>people.map(person=>{const day=getDay(person,date);return `<tr><td>${escape(date)}<br>${weekdays[weekday(date)]}</td><td>${escape(person.name)}</td><td class="${day.off?'off':''}">${day.off?'Day Off':escape(day.label||'ยังไม่กำหนดกะ')}</td></tr>`;}).join('')).join('')}</tbody></table>`;
  }
  function usedDays(start,end,part,year) {
    if(!validDate(start)||!validDate(end)||end<start)return 0;
    const from=start>year+'-01-01'?start:year+'-01-01',to=end<year+'-12-31'?end:year+'-12-31';
    if(to<from)return 0;
    if(part==='morning'||part==='afternoon')return 0.5;
    return Math.round((Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/86400000)+1;
  }
  function documentSignoffMarkup(person,approver='') {
    return '<section class="document-signoff" style="margin-top:12mm;break-inside:avoid;page-break-inside:avoid">'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12mm;text-align:center">'+
      [[person.name,'พนักงานผู้ยื่นคำขอ'],[approver,'ผู้อนุมัติ']].map(([name,role])=>
        '<div><div style="height:23mm"></div><div style="border-top:1px solid #53657b;padding-top:2mm">ลงลายมือชื่อ'+
        '<br>('+escape(name||'........................................')+')<br>'+escape(role)+
        '<br>วันที่ ______ / ______ / ______</div></div>').join('')+
      '</div><div aria-hidden="true" style="width:42mm;height:30mm;margin:10mm auto 0"></div></section>';
  }
  function requestDocument(person,title,fields,details,status,created,reviewed,labels={},options={}) {
    const rows = [['พนักงาน',person.name],['รหัสพนักงาน',person.code],['แผนก',person.department],['วันที่ยื่น',created],['สถานะ',status],...Object.entries(fields||{}).filter(([,v])=>v!==''&&v!=null).map(([k,v])=>[labels[k]||k,v]),['รายละเอียดเพิ่มเติม',details],['ผลพิจารณา',reviewed]];
    return '<h1>บริษัท วันดี ออนไลน์ จำกัด</h1><h2>'+escape(title)+'</h2><table><tbody>'+rows.map(([k,v])=>'<tr><th style="width:30%">'+escape(k)+'</th><td>'+escape(v||'—')+'</td></tr>').join('')+'</tbody></table>'+
      (options.documentSignoff?documentSignoffMarkup(person,options.approverName):'<div class="signatures"><div>พนักงานผู้ยื่นคำขอ</div><div>ผู้อนุมัติ</div></div>');
  }
  function disciplineDocument(person,record) {
    const f=record.form_data||{},rows=[['พนักงาน',person.name],['รหัสพนักงาน',person.code],['ตำแหน่ง',person.position],['แผนก',person.department],['วันที่ออกเอกสาร',record.incident_date],['ประเภทการเตือน',typeLabel(f.selection||record.record_type)],['โทษสถานใด?',f.severity],['รายละเอียดเหตุการณ์',record.details],['ข้อบังคับหรือระเบียบที่เกี่ยวข้อง',f.regulation],['หากมีการกระทำผิดซ้ำ',record.action_taken]];
    return '<h1>บริษัท วันดี ออนไลน์ จำกัด</h1><h2>หนังสือเตือนและการลงโทษ</h2><table><tbody>'+rows.map(([k,v])=>'<tr><th style="width:30%">'+escape(k)+'</th><td>'+escape(v||'—')+'</td></tr>').join('')+'</tbody></table><div class="signatures">'+[[person.name,'พนักงานผู้รับทราบ'],[f.issuer,'ผู้ออกใบเตือน'],[f.supervisor,'ผู้บังคับบัญชา'],[f.generalManager,'ผู้จัดการทั่วไป']].map(([name,role])=>'<div>'+escape(name||'ลงชื่อ ____________________')+'<br>'+escape(role)+'<br>วันที่ __________</div>').join('')+'</div><p>'+escape(acknowledgment)+'</p>';
  }
  root.WorkTimeHR = {weekdays,warningTypes,leaveTypes,escape,validDate,weekday,monthDates,typeLabel,nextWarning,consequence,acknowledgment,daysOffMarkup,shiftChange,dayOff,swapProblem,printHtml,rosterDocument,usedDays,requestDocument,documentSignoffMarkup,disciplineDocument,makePdf,downloadPdf,rosterPdf,requestRows,disciplineRows};
})(globalThis);
