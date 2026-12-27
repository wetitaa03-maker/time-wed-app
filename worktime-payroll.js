/* Shared payroll item catalog, Excel template and HR adjustment form. */
(function (root) {
  'use strict';
  // HR can revise these names centrally when the company approves its item list.
  const catalog = Object.freeze({
    income: Object.freeze(['เบี้ยขยัน','ค่าล่วงเวลา (OT)','ค่าคอมมิชชั่น','โบนัส','ค่าตำแหน่ง','ค่าเดินทาง','ค่าอาหาร','เงินได้อื่นที่บริษัทอนุมัติ']),
    deduction: Object.freeze(['ประกันสังคม','ภาษีหัก ณ ที่จ่าย','กองทุนสำรองเลี้ยงชีพ','เงินกู้พนักงาน','เงินเบิกล่วงหน้า','กยศ.','ผ่อนโทรศัพท์','รายการหักอื่นที่บริษัทอนุมัติ'])
  });
  const categories = {income:'เงินได้เพิ่ม', deduction:'เงินหัก'};
  const headers = ['รหัสพนักงาน','ประเภทรายการ','ชื่อรายการ','จำนวนเงิน','เดือนที่เริ่มใช้','ทำซ้ำทุกเดือน'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '');
  const validItem = (category,label) => !!catalog[category]?.includes(label);
  const validAmount = value => Number.isFinite(value)&&value>0&&value<=9999999999.99&&Math.abs(value*100-Math.round(value*100))<0.001;
  const roundMoney = value => Math.round((value+Number.EPSILON)*100)/100;
  const applies = (item,month) => validMonth(month) && validMonth(item.startMonth) && (item.recurring?item.startMonth<=month:item.startMonth===month);
  const totals = (base,special,items) => {
    const sum = rows => rows.reduce((n,x)=>n+(Number(x.amount)||0),0);
    const gross = roundMoney((Number(base)||0)+sum(special)+sum(items.filter(x=>x.category==='income')));
    const deductions = roundMoney(sum(items.filter(x=>x.category==='deduction')));
    return {gross,deductions,net:roundMoney(gross-deductions)};
  };
  const crcTable = Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  function zip(files) {
    const encoder=new TextEncoder(), chunks=[], directory=[];
    let offset=0, directorySize=0;
    const bytes=(size,write)=>{const a=new Uint8Array(size),v=new DataView(a.buffer);write(v);return a;};
    const u16=(v,p,n)=>v.setUint16(p,n,true),u32=(v,p,n)=>v.setUint32(p,n>>>0,true);
    for(const [path,content] of Object.entries(files)){
      const name=encoder.encode(path),data=encoder.encode(content);
      let crc=0xffffffff;for(const b of data)crc=crcTable[(crc^b)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
      const local=bytes(30,v=>{u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u16(v,12,33);u32(v,14,crc);u32(v,18,data.length);u32(v,22,data.length);u16(v,26,name.length);});
      const central=bytes(46,v=>{u32(v,0,0x02014b50);u16(v,4,20);u16(v,6,20);u16(v,8,0x800);u16(v,14,33);u32(v,16,crc);u32(v,20,data.length);u32(v,24,data.length);u16(v,28,name.length);u32(v,42,offset);});
      chunks.push(local,name,data);directory.push(central,name);offset+=local.length+name.length+data.length;directorySize+=central.length+name.length;
    }
    const end=bytes(22,v=>{u32(v,0,0x06054b50);u16(v,8,Object.keys(files).length);u16(v,10,Object.keys(files).length);u32(v,12,directorySize);u32(v,16,offset);});
    const parts=[...chunks,...directory,end],out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;
    for(const part of parts){out.set(part,pos);pos+=part.length;}return out;
  }
  function templateBytes(){
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
    const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const cell=(ref,value,style=0)=>'<c r="'+ref+'"'+(style?' s="'+style+'"':'')+' t="inlineStr"><is><t xml:space="preserve">'+escape(value)+'</t></is></c>';
    const row=(n,values,style=0)=>'<row r="'+n+'">'+values.map((v,i)=>v==null?'':cell(String.fromCharCode(65+i)+n,v,style)).join('')+'</row>';
    const sheet=(body,extra='')=>xml+'<worksheet xmlns="'+ns+'">'+body+extra+'</worksheet>';
    const validation=(range,formula)=>'<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="กรุณาเลือกรายการ" error="เลือกรายการจากตัวเลือก" sqref="'+range+'"><formula1>'+escape(formula)+'</formula1></dataValidation>';
    const validations='<dataValidations count="3">'+validation('B2:B501','Categories')+validation('C2:C501','INDIRECT(IF($B2="เงินได้เพิ่ม","IncomeItems",IF($B2="เงินหัก","DeductionItems","EmptyItems")))')+validation('F2:F501','Recurrences')+'</dataValidations>';
    const form=sheet('<cols><col min="1" max="1" width="20" customWidth="1" style="1"/><col min="2" max="3" width="30" customWidth="1"/><col min="4" max="4" width="18" customWidth="1"/><col min="5" max="5" width="22" customWidth="1" style="1"/><col min="6" max="6" width="20" customWidth="1"/></cols><sheetData>'+row(1,headers,2)+'</sheetData>',validations);
    const guide=sheet('<cols><col min="1" max="1" width="105" customWidth="1"/></cols><sheetData>'+[
      'วิธีใช้แบบฟอร์มเงินได้เพิ่มและเงินหัก',
      'สำหรับ HR ใช้ตั้งค่าเงินได้เพิ่มและเงินหักของพนักงานใหม่ หรือเพิ่มรายการให้พนักงานในระบบ',
      'ให้ HR ตรวจสอบว่าพนักงานได้รับเงินได้และมีรายการหักใดบ้าง พร้อมระบุจำนวนเงินและเดือนเริ่มใช้',
      'ใช้ชีต รายการ เพื่อกรอกข้อมูลหนึ่งรายการต่อแถว สูงสุด 500 แถว',
      'รหัสพนักงานต้องตรงกับรหัสในระบบ พนักงานต้องมีข้อมูลเงินเดือนพื้นฐานแล้ว',
      'เลือกประเภทรายการในคอลัมน์ B ก่อน แล้วเลือกชื่อรายการในคอลัมน์ C จากเมนูที่ตรงกับประเภท',
      'ชื่อรายการอ้างอิงจากรายการกลางของโปรแกรม กรุณาเลือกจากเมนูเพื่อให้ชื่อสอดคล้องกัน',
      'กรอกจำนวนเงินเป็นบาท และเดือนที่เริ่มใช้ในรูปแบบ YYYY-MM เช่น 2026-12',
      'เลือก ใช่ เพื่อใช้ทุกเดือนตั้งแต่เดือนเริ่มต้น หรือ ไม่ใช่ เพื่อใช้เฉพาะเดือนนั้น',
      'ใช้เมนูนำเข้าจาก Excel ในสลิปและเงินเดือนเพื่อบันทึก ระบบจะนำรายการไปคำนวณสลิปตามเดือนที่มีผล',
      'การนำเข้าแต่ละครั้งจะเพิ่มรายการใหม่ โปรดตรวจสอบรายการเดิมก่อนนำเข้าซ้ำ',
      'รายชื่ออ้างอิงอยู่ในชีต รายการให้เลือก'
    ].map((v,i)=>row(i+1,[v],i===0?2:0)).join('')+'</sheetData>');
    const listRows=[row(1,['เงินได้เพิ่ม','เงินหัก','ประเภท','ทำซ้ำ'],2)];
    for(let i=0;i<Math.max(catalog.income.length,catalog.deduction.length,2);i++)listRows.push(row(i+2,[catalog.income[i]??null,catalog.deduction[i]??null,[categories.income,categories.deduction][i]??null,['ใช่','ไม่ใช่'][i]??null]));
    const list=sheet('<cols><col min="1" max="4" width="32" customWidth="1"/></cols><sheetData>'+listRows.join('')+'</sheetData>');
    const defined=[['IncomeItems','A2:A'+(catalog.income.length+1)],['DeductionItems','B2:B'+(catalog.deduction.length+1)],['Categories','C2:C3'],['Recurrences','D2:D3'],['EmptyItems','E2']].map(([name,range])=>'<definedName name="'+name+'">'+escape("'รายการให้เลือก'!"+range.replace(/([A-Z])(\d+)/g,'$$$1$$$2'))+'</definedName>').join('');
    const workbook=xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+['รายการ','วิธีใช้','รายการให้เลือก'].map((name,i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><definedNames>'+defined+'</definedNames></workbook>';
    const relationships=(items)=>xml+'<Relationships xmlns="'+pkg+'">'+items.map(([id,type,target])=>'<Relationship Id="'+id+'" Type="'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
    const styles=xml+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const contentTypes=xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+[1,2,3].map(i=>'<Override PartName="/xl/worksheets/sheet'+i+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
    return zip({'[Content_Types].xml':contentTypes,'_rels/.rels':relationships([['rId1',rel+'/officeDocument','xl/workbook.xml']]),'xl/workbook.xml':workbook,'xl/_rels/workbook.xml.rels':relationships([...([1,2,3].map(i=>['rId'+i,rel+'/worksheet','worksheets/sheet'+i+'.xml'])),['rId4',rel+'/styles','styles.xml']]),'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':form,'xl/worksheets/sheet2.xml':guide,'xl/worksheets/sheet3.xml':list});
  }
  function downloadTemplate(){
    const url=URL.createObjectURL(new Blob([templateBytes()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');link.href=url;link.download='แบบฟอร์มเงินได้เพิ่มและเงินหัก.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function parseRows(rows,people,makeId){
    if(!rows.length||headers.some((h,i)=>String(rows[0][i]??'').trim()!==h))throw Error('หัวตารางไม่ตรงกับแบบฟอร์ม กรุณาดาวน์โหลดแบบฟอร์มล่าสุด');
    const data=rows.slice(1).map((r,i)=>({r,line:i+2})).filter(({r})=>r.some(v=>String(v??'').trim()));
    if(!data.length||data.length>500)throw Error('กรุณากรอก 1–500 รายการ');
    return data.map(({r,line})=>{
      const [code,categoryText,label,amountText,month,repeat]=r.map(v=>String(v??'').trim());
      const person=people.find(p=>String(p.code).toLowerCase()===code?.toLowerCase());
      const category=Object.keys(categories).find(k=>categories[k]===categoryText);
      const amount=Number(String(amountText||'').replace(/,/g,''));
      if(!person||!validItem(category,label)||!validAmount(amount)||!validMonth(month)||!['ใช่','ไม่ใช่'].includes(repeat))throw Error('แถว '+line+' กรุณาตรวจรหัสพนักงาน ประเภท ชื่อรายการ จำนวนเงิน เดือน และการทำซ้ำ');
      return {id:makeId(),employeeId:person.id,employeeName:person.name,category,label,amount,startMonth:month,recurring:repeat==='ใช่'};
    });
  }
  function mountPanel(container,options){
    if(!container)return;
    const people=options.people, makeId=()=>root.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
    let items=options.items.slice(), editing='', busy=false;
    const departments=[...new Set(people.map(p=>p.department).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'th'));
    function render(){
      container.innerHTML='<div class="wt-payroll-heading"><div><h2>รายการเงินได้เพิ่มและเงินหัก</h2><p>ตั้งค่ารายการรายบุคคลจากชื่อกลางของโปรแกรม ใช้ได้กับรอบเดือนที่กำหนด</p></div><div class="wt-payroll-actions"><button type="button" data-action="template">ดาวน์โหลดแบบฟอร์ม Excel</button><button type="button" data-action="import">นำเข้าจาก Excel</button><input type="file" accept=".xlsx,.xls" data-file hidden></div></div>'+
        '<p class="wt-payroll-hint">สำหรับ HR ใช้แบบฟอร์ม Excel เมื่อต้องการตั้งค่าเงินได้เพิ่มและเงินหักให้พนักงานใหม่ที่มีรหัสและเงินเดือนในระบบแล้ว เลือกประเภทและชื่อรายการจากเมนูใน Excel พร้อมระบุจำนวนเงินและเดือนเริ่มใช้ เมื่อนำเข้า ระบบจะบันทึกรายการเพื่อคำนวณสลิปตามเดือนที่มีผล การนำเข้าซ้ำจะเพิ่มรายการใหม่</p>'+
        '<form class="wt-payroll-form"><label>แผนก<select name="department"><option value="">ทุกแผนก</option>'+departments.map(d=>'<option>'+escape(d)+'</option>').join('')+'</select></label>'+
        '<label>พนักงาน<select name="employee" required></select></label><label>ประเภทรายการ<select name="category">'+Object.entries(categories).map(([k,v])=>'<option value="'+k+'">'+escape(v)+'</option>').join('')+'</select></label>'+
        '<label>ชื่อรายการ<select name="label" required></select></label><label>รายละเอียด<input name="details" maxlength="500"></label>'+
        '<label>จำนวนเงิน (บาท)<input name="amount" type="number" min="0.01" step="0.01" required></label>'+
        '<label>เดือนที่เริ่มใช้<input name="month" type="month" required></label><label class="wt-payroll-check"><input name="recurring" type="checkbox" checked> ใช้ซ้ำทุกเดือน</label>'+
        '<div class="wt-payroll-actions"><button type="submit" data-save>เพิ่มรายการ</button><button type="button" data-action="cancel" hidden>ยกเลิกการแก้ไข</button></div></form>'+
        '<p class="wt-payroll-message" role="status" aria-live="polite"></p><div class="wt-payroll-table"><table><thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ชื่อรายการ</th><th>จำนวนเงิน</th><th>เริ่มใช้</th><th>การทำซ้ำ</th><th>ดำเนินการ</th></tr></thead><tbody>'+
        (items.length?items.map(item=>{const person=people.find(p=>p.id===item.employeeId);return '<tr><td>'+escape(person?.name||item.employeeName||'พนักงาน')+'</td><td>'+escape(categories[item.category]||'')+'</td><td>'+escape(item.label)+(item.details?'<small>'+escape(item.details)+'</small>':'')+'</td><td>'+escape(Number(item.amount).toLocaleString('th-TH',{minimumFractionDigits:2}))+'</td><td>'+escape(item.startMonth)+'</td><td>'+(item.recurring?'ทุกเดือน':'ครั้งเดียว')+'</td><td><button type="button" data-edit="'+escape(item.id)+'">แก้ไข</button> <button type="button" data-delete="'+escape(item.id)+'">ลบ</button></td></tr>';}).join(''):'<tr><td colspan="7">ยังไม่มีรายการเงินได้เพิ่มหรือเงินหัก</td></tr>')+'</tbody></table></div>';
      const form=container.querySelector('form'),fields=form.elements, message=container.querySelector('[role="status"]');
      const inform=(text,error=false)=>{message.textContent=text;message.classList.toggle('is-error',error);};
      function employeeChoices(selected=''){
        const visible=people.filter(p=>!fields.department.value||p.department===fields.department.value);
        fields.employee.innerHTML='<option value="">เลือกพนักงาน</option>'+visible.map(p=>'<option value="'+escape(p.id)+'">'+escape(p.code+' · '+p.name)+'</option>').join('');
        fields.employee.value=selected;
      }
      function itemChoices(selected=''){
        fields.label.innerHTML='<option value="">เลือกชื่อรายการ</option>'+catalog[fields.category.value].map(label=>'<option>'+escape(label)+'</option>').join('');
        fields.label.value=selected;
      }
      employeeChoices();itemChoices();fields.month.value=options.month||new Date().toISOString().slice(0,7);
      fields.department.addEventListener('change',()=>employeeChoices());
      fields.category.addEventListener('change',()=>itemChoices());
      async function commit(next,changedIds,success){
        if(busy)return;busy=true;container.querySelectorAll('button').forEach(b=>b.disabled=true);
        try{await options.persist(next,[...new Set(changedIds)]);items=next;editing='';busy=false;render();container.querySelector('[role="status"]').textContent=success;options.onChange?.();}
        catch(error){inform(error.message||'บันทึกรายการไม่สำเร็จ',true);busy=false;container.querySelectorAll('button').forEach(b=>b.disabled=false);}
      }
      form.addEventListener('submit',event=>{
        event.preventDefault();if(busy)return;
        const person=people.find(p=>p.id===fields.employee.value), category=fields.category.value, label=fields.label.value, amount=Number(fields.amount.value), startMonth=fields.month.value;
        if(!person||!validItem(category,label)||!validAmount(amount)||!validMonth(startMonth)){inform('กรุณาตรวจสอบข้อมูลรายการให้ครบถ้วน และระบุจำนวนเงินไม่เกิน 2 ตำแหน่ง',true);return;}
        const old=items.find(x=>x.id===editing);
        const item={...old,id:old?.id||makeId(),employeeId:person.id,employeeName:person.name,category,label,amount,startMonth,recurring:fields.recurring.checked,details:fields.details.value.trim()};
        const next=old?items.map(x=>x.id===old.id?item:x):[...items,item];
        commit(next,[person.id,...(old?[old.employeeId]:[])],old?'บันทึกการแก้ไขแล้ว':'เพิ่มรายการแล้ว');
      });
      container.querySelector('[data-action="template"]').onclick=downloadTemplate;
      const file=container.querySelector('[data-file]');
      container.querySelector('[data-action="import"]').onclick=()=>file.click();
      file.onchange=async()=>{
        const selected=file.files?.[0];if(!selected)return;
        try{
          if(selected.size>5*1024*1024)throw Error('ไฟล์ Excel ต้องไม่เกิน 5 MB');
          const rows=await root.WorkTimeXlsx.readRows(selected,'รายการ');
          const added=parseRows(rows,people,makeId);
          await commit([...items,...added],added.map(x=>x.employeeId),'นำเข้า '+added.length+' รายการแล้ว');
        }catch(error){inform(error.message||'อ่านไฟล์ Excel ไม่สำเร็จ',true);}
        finally{file.value='';}
      };
      const cancel=container.querySelector('[data-action="cancel"]');
      cancel.onclick=()=>{editing='';render();};
      container.querySelector('tbody').onclick=event=>{
        const edit=event.target.closest('[data-edit]'),del=event.target.closest('[data-delete]');
        if(edit){
          const item=items.find(x=>x.id===edit.dataset.edit);if(!item)return;
          editing=item.id;fields.department.value='';employeeChoices(item.employeeId);fields.category.value=item.category;itemChoices(item.label);
          fields.details.value=item.details||'';fields.amount.value=item.amount;fields.month.value=item.startMonth;fields.recurring.checked=!!item.recurring;
          container.querySelector('[data-save]').textContent='บันทึกการแก้ไข';cancel.hidden=false;fields.label.focus();
          if(!validItem(item.category,item.label))inform('กรุณาเลือกชื่อรายการจากรายการกลางก่อนบันทึก',true);
        }else if(del){
          const item=items.find(x=>x.id===del.dataset.delete);
          if(item&&root.confirm('ต้องการลบรายการนี้หรือไม่?'))commit(items.filter(x=>x.id!==item.id),[item.employeeId],'ลบรายการแล้ว');
        }
      };
    }
    render();
  }
  root.WorkTimePayroll={catalog,categories,headers,validMonth,validItem,validAmount,applies,totals,templateBytes,downloadTemplate,parseRows,mountPanel,escape,zip};
})(globalThis);
