/* Department work calendar and employee directory. */
(function (root) {
  'use strict';
  const months = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  const weekdays = ['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.'];
  const palette = [
    ['#e5f1ff','#164b86','#8ab8ed'], ['#eee8ff','#5834a4','#b8a4ee'],
    ['#e0f5ed','#156448','#83c9ae'], ['#fff0d8','#80500a','#e7b663'],
    ['#fce7f2','#87305b','#e6a0c2'], ['#def3f8','#176078','#83c5d6'],
    ['#e9eddb','#4a6024','#b2c479'], ['#f3e9e0','#70431c','#cba383']
  ];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad = n => String(n).padStart(2,'0');
  const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '') && +value.slice(0,4)>=1900 && +value.slice(0,4)<=2200;
  const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).reduce((a,p)=>({...a,[p.type]:p.value}),{});
  const todayISO = () => {const d=today();return d.year+'-'+d.month+'-'+d.day;};
  const monthTitle = month => months[+month.slice(5)-1]+' '+(+month.slice(0,4)+543);
  const dayName = date => weekdays[new Date(date+'T12:00:00Z').getUTCDay()];
  const shiftKey = day => 's:'+JSON.stringify([day.name,day.start,day.end]);
  const filterKey = day => day.kind==='shift' ? shiftKey(day) : day.kind;
  const normalizeTime = value => /^\d{2}:\d{2}/.test(String(value||'')) ? String(value).slice(0,5) : '';
  function indexBy(rows,key) {
    const map=new Map();
    for(const row of rows||[]) {
      const id=String(row[key]??'');
      if(!map.has(id))map.set(id,[]);
      map.get(id).push(row);
    }
    return map;
  }
  function normalizeDay(day) {
    if (!day) return {kind:'unassigned',name:'ยังไม่กำหนดกะ',start:'',end:'',note:''};
    const kind = ['shift','off','leave','unassigned'].includes(day.kind) ? day.kind : 'unassigned';
    const name = kind==='shift' ? String(day.name||'กะงาน') : ({off:'Day Off',leave:'ลางาน',unassigned:'ยังไม่กำหนดกะ'}[kind]);
    return {kind,name,start:normalizeTime(day.start),end:normalizeTime(day.end),note:String(day.note||'')};
  }
  function timeLabel(day) {
    if (day.kind!=='shift') return '';
    if (!day.start || !day.end) return day.start ? 'เริ่ม '+day.start+' น.' : day.end ? 'สิ้นสุด '+day.end+' น.' : 'ไม่ระบุเวลา';
    return day.start.replace(':','.')+'–'+day.end.replace(':','.')+' น.'+(day.end<day.start?' (ข้ามวัน)':'');
  }
  function departments(people, provided=[]) {
    const map=new Map();
    for (const d of provided) {
      const id=String(d.id||'__none__');
      map.set(id,{id,name:String(d.name||'ไม่ระบุแผนก'),people:[]});
    }
    for (const person of people) {
      const id=String(person.departmentId||'__none__');
      if(!map.has(id))map.set(id,{id,name:String(person.department||'ไม่ระบุแผนก'),people:[]});
      map.get(id).people.push(person);
    }
    return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'th'));
  }
  function buildMonth(month,people,depts,getDay) {
    if(!validMonth(month))return [];
    const byDept=new Map(depts.map(d=>[d.id,d]));
    return root.WorkTimeHR.monthDates(month).map(date=>{
      const map=new Map();
      for(const person of people) {
        if(person.startDate && person.startDate>date)continue;
        const day=normalizeDay(getDay(person,date));
        const deptId=String(person.departmentId||'__none__'), key=JSON.stringify([deptId,filterKey(day)]);
        if(!map.has(key))map.set(key,{...day,deptId,department:byDept.get(deptId)?.name||person.department||'ไม่ระบุแผนก',key:filterKey(day),people:[]});
        map.get(key).people.push({person,note:day.note});
      }
      const order={shift:0,off:1,leave:2,unassigned:3};
      const groups=[...map.values()].sort((a,b)=>a.department.localeCompare(b.department,'th')||order[a.kind]-order[b.kind]||a.name.localeCompare(b.name,'th')||a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
      return {date,groups};
    });
  }
  function filterDays(days,dept,filter) {
    return days.map(d=>({date:d.date,groups:d.groups.filter(g=>(!dept||g.deptId===dept)&&(!filter||g.key===filter))}));
  }
  function colorMap(days) {
    const keys=[...new Set(days.flatMap(d=>d.groups.filter(g=>g.kind==='shift').map(g=>g.key)))].sort();
    return new Map(keys.map((key,i)=>{
      const hue=(i*137.508)%360;
      return [key,palette[i]||['hsl('+hue+' 65% 94%)','hsl('+hue+' 65% 25%)','hsl('+hue+' 53% 70%)']];
    }));
  }
  function tone(group,colors) {
    const c=group.kind==='off'?['#ffe8e8','#a51f26','#e8a2a4']:group.kind==='leave'?['#eef0f5','#46536a','#aab3c3']:group.kind==='unassigned'?['#f3f4f6','#4c5563','#b5bdc9']:colors.get(group.key)||palette[0];
    return '--wt-bg:'+c[0]+';--wt-ink:'+c[1]+';--wt-line:'+c[2];
  }
  function groupTitle(g) {return g.name+(timeLabel(g)?' · '+timeLabel(g):'');}
  function personLabel(entry) {return entry.person.name+(entry.note?' · '+entry.note:'');}
  function groupHtml(g,colors,showDept,limit) {
    const names=g.people.slice(0,limit).map(p=>'<li>'+esc(personLabel(p))+'</li>').join('');
    const more=g.people.length>limit?'<small class="wt-cal-more">อีก '+(g.people.length-limit)+' คน</small>':'';
    return '<div class="wt-cal-group" style="'+tone(g,colors)+'">'+
      (showDept?'<div class="wt-cal-dept">'+esc(g.department)+'</div>':'')+
      '<b>'+esc(groupTitle(g))+'</b><span class="wt-cal-count">'+g.people.length+' คน</span>'+
      '<ul>'+names+'</ul>'+more+'</div>';
  }
  function groupSummaryHtml(g,colors,showDept) {
    return '<div class="wt-cal-group wt-cal-group-summary" style="'+tone(g,colors)+'">'+
      (showDept?'<div class="wt-cal-dept">'+esc(g.department)+'</div>':'')+
      '<b>'+esc(groupTitle(g))+'</b></div>';
  }
  function xml(value) {
    return esc(String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,''));
  }
  function workbookBytes(rows) {
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
    const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const rels=(type,target)=>head+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/'+type+'" Target="'+target+'"/></Relationships>';
    const sheet=head+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
      '<cols><col min="1" max="16" width="24" customWidth="1"/></cols><sheetData>'+
      rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
        const ref=String.fromCharCode(65+j)+(i+1);
        return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
      }).join('')+'</row>').join('')+'</sheetData></worksheet>';
    return root.WorkTimePayroll.zip({
      '[Content_Types].xml':head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels':rels('officeDocument','xl/workbook.xml'),
      'xl/workbook.xml':head+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="ตารางงาน" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':rels('worksheet','worksheets/sheet1.xml'),
      'xl/worksheets/sheet1.xml':sheet
    });
  }
  function calendarRows(days) {
    return [['วันที่','แผนก','รหัสพนักงาน','พนักงาน','สถานะ','กะ','เวลาเริ่ม','เวลาสิ้นสุด','หมายเหตุ'],
      ...days.flatMap(d=>d.groups.flatMap(g=>g.people.map(({person,note})=>[d.date,g.department,person.code||'',person.name,g.kind==='shift'?'ทำงาน':g.name,g.kind==='shift'?g.name:'',g.start,g.end,note])))];
  }
  function employeeRows(depts) {
    return [['แผนก','รหัสพนักงาน','ชื่อพนักงาน'],...depts.flatMap(d=>d.people.map(p=>[d.name,p.code||'',p.name]))];
  }
  function download(blob,name) {
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name.replace(/[\\/:*?"<>|]/g,'_');a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function exportExcel(rows,name) {
    download(new Blob([workbookBytes(rows)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name+'.xlsx');
  }
  function weekRows(days) {
    if(!days.length)return [];
    const offset=new Date(days[0].date+'T12:00:00Z').getUTCDay();
    const cells=[...Array(offset).fill(null),...days];
    while(cells.length%7)cells.push(null);
    return Array.from({length:cells.length/7},(_,i)=>cells.slice(i*7,i*7+7));
  }
  function calendarPrint(days,title,colors,showDept) {
    return '<h1>'+esc(title)+'</h1>'+weekRows(days).map(week=>
      '<table style="table-layout:fixed;font-size:8pt"><thead><tr>'+weekdays.map(w=>'<th>'+w+'</th>').join('')+'</tr></thead><tbody><tr>'+
      week.map(d=>'<td style="width:14.28%;overflow-wrap:anywhere">'+(d?'<b>'+esc(d.date.slice(8))+'</b>'+
        d.groups.map(g=>'<div style="margin:4px 0;padding:3px;border-left:2px solid '+tone(g,colors).match(/--wt-line:([^;]+)/)[1]+';background:'+tone(g,colors).match(/--wt-bg:([^;]+)/)[1]+'">'+
          (showDept?'<b>'+esc(g.department)+'</b><br>':'')+esc(groupTitle(g))+' ('+g.people.length+')<br>'+
          g.people.map(p=>esc(personLabel(p))).join('<br>')+'</div>').join(''):'')+'</td>').join('')+
      '</tr></tbody></table>').join('');
  }
  function employeePrint(depts,title) {
    return '<h1>'+esc(title)+'</h1><table><thead><tr><th>แผนก</th><th>รหัสพนักงาน</th><th>ชื่อพนักงาน</th></tr></thead><tbody>'+
      employeeRows(depts).slice(1).map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  // A landscape page per week, with continuation pages for crowded dates.
  function calendarPdf(days,title,colors,showDept) {
    const width=842,height=595,margin=26,col=(width-margin*2)/7,top=92,bottom=height-26,images=[];
    const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height*2;
    const ctx=canvas.getContext('2d');ctx.scale(2,2);
    const font=(bold,size=10)=>{ctx.font=(bold?'bold ':'')+size+'px "Leelawadee UI", Tahoma, sans-serif';};
    function wrap(text,max) {
      const words=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('th',{granularity:'word'}).segment(String(text))].map(s=>s.segment):Array.from(String(text));
      const lines=[];let line='';
      for(const word of words) {
        if(ctx.measureText(line+word).width<=max){line+=word;continue;}
        if(line){lines.push(line);line='';}
        for(const ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>max){lines.push(line);line='';}line+=ch;}
      }
      if(line||!lines.length)lines.push(line);
      return lines;
    }
    for(const week of weekRows(days)) {
      const columns=week.map(d=>{
        if(!d)return [];
        const lines=[];
        for(const g of d.groups) {
          const c=tone(g,colors).match(/--wt-ink:([^;]+)/)[1];
          font(true);
          for(const text of wrap((showDept?g.department+' · ':'')+groupTitle(g)+' ('+g.people.length+')',col-12))lines.push({text,bold:true,color:c});
          font(false);
          for(const p of g.people)for(const text of wrap('• '+personLabel(p),col-12))lines.push({text,color:c});
          lines.push({text:''});
        }
        return lines;
      });
      const capacity=Math.floor((bottom-top-20)/13),pages=Math.max(1,...columns.map(c=>Math.ceil(c.length/capacity)));
      for(let page=0;page<pages;page++) {
        ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
        ctx.fillStyle='#18334e';font(true,17);ctx.fillText(title,margin,31);
        font(false,10);ctx.fillStyle='#40556c';ctx.fillText('สัปดาห์ '+(week.find(Boolean)?.date||'')+(pages>1?' · ส่วน '+(page+1)+' / '+pages:''),margin,49);
        for(let i=0;i<7;i++) {
          const x=margin+i*col,d=week[i];
          ctx.fillStyle='#eaf0f7';ctx.fillRect(x,60,col,32);
          ctx.strokeStyle='#a7b3c2';ctx.strokeRect(x,60,col,bottom-60);
          ctx.fillStyle='#18334e';font(true,11);ctx.fillText(weekdays[i]+(d?' '+d.date.slice(8):''),x+5,80);
          let y=top+14;
          for(const line of columns[i].slice(page*capacity,(page+1)*capacity)) {
            font(!!line.bold);ctx.fillStyle=line.color||'#18263a';ctx.fillText(line.text,x+5,y);y+=13;
          }
        }
        const raw=atob(canvas.toDataURL('image/jpeg',0.92).split(',')[1]);
        images.push({width:canvas.width,height:canvas.height,pageWidth:841.89,pageHeight:595.28,bytes:Uint8Array.from(raw,c=>c.charCodeAt(0))});
      }
    }
    download(root.WorkTimeHR.makePdf(images),title+'.pdf');
  }
  function mount(element,options,state={}) {
    if(!element)return;
    const people=(options.people||[]).map(p=>({...p,id:String(p.id),departmentId:String(p.departmentId||'__none__')}));
    const depts=departments(people,options.departments||[]);
    if(!validMonth(state.month))state.month=validMonth(options.initialMonth)?options.initialMonth:todayISO().slice(0,7);
    if(state.department===undefined)state.department=depts.find(d=>d.people.length)?.id||'';
    else if(state.department&&!depts.some(d=>d.id===state.department))state.department='';
    if(!state.openDepartments || typeof state.openDepartments.has!=='function')state.openDepartments=new Set();
    state.filter=state.filter||'';
    state.detailOpen=Boolean(state.detailOpen);
    state.scope=state.scope==='all'?'all':'selected';
    if(!state.date?.startsWith(state.month))state.date=todayISO().startsWith(state.month)?todayISO():state.month+'-01';
    let cacheMonth='',days=[],colors=new Map(),visible=[],visibleDepts=[],filterOptions=[];
    function prepare() {
      if(cacheMonth!==state.month) {
        days=buildMonth(state.month,people,depts,options.getDay);
        colors=colorMap(days);cacheMonth=state.month;
      }
      const deptDays=filterDays(days,state.department,'');
      const groups=deptDays.flatMap(d=>d.groups);
      const shifts=new Map(groups.filter(g=>g.kind==='shift').map(g=>[g.key,groupTitle(g)]));
      filterOptions=[['','ทุกกะและวันหยุด'],...[...shifts].sort((a,b)=>a[1].localeCompare(b[1],'th')),['off','Day Off'],['leave','ลางาน'],['unassigned','ยังไม่กำหนดกะ']];
      if(!filterOptions.some(([key])=>key===state.filter))state.filter='';
      visible=filterDays(days,state.department,state.filter);
      visibleDepts=depts.filter(d=>!state.department||d.id===state.department);
      return [...new Map(groups.map(g=>[g.key,g])).values()].sort((a,b)=>a.kind.localeCompare(b.kind)||groupTitle(a).localeCompare(groupTitle(b),'th'));
    }
    function draw() {
      const legends=prepare(),monthNumber=+state.month.slice(5),year=+state.month.slice(0,4),showDept=!state.department,currentDay=todayISO();
      const notice=options.getNotice?.(state.month,state.department)||options.notice||'';
      const selected=visible.find(d=>d.date===state.date);
      const button=(action,label)=>'<button type="button" class="wt-cal-button" data-action="'+action+'">'+label+'</button>';
      const option=(value,label,chosen)=>'<option value="'+esc(value)+'"'+(chosen?' selected':'')+'>'+esc(label)+'</option>';
      const cells=weekRows(visible).flat().map(d=>{
        if(!d)return '<div class="wt-cal-blank" aria-hidden="true"></div>';
        const summaryGroups=d.groups.filter(g=>g.kind==='shift'||g.kind==='off');
        const preview=summaryGroups.slice(0,3),off=summaryGroups.find(g=>g.kind==='off');
        if(off&&!preview.includes(off)&&preview.length)preview[preview.length-1]=off;
        const extra=summaryGroups.length>3;
        return '<article class="wt-cal-cell'+(d.date===state.date?' is-selected':'')+(d.date===currentDay?' is-today':'')+'" data-date="'+d.date+'">'+
          '<button type="button" class="wt-cal-day" data-open-day="'+d.date+'" aria-pressed="'+(d.date===state.date)+'"><b>'+Number(d.date.slice(8))+'</b><small>'+dayName(d.date)+'</small></button>'+
          (d.groups.length?preview.map(g=>groupSummaryHtml(g,colors,showDept)).join(''):'<span class="wt-cal-empty">ไม่มีรายการ</span>')+
          (extra?'<button type="button" class="wt-cal-detail-link" data-open-day="'+d.date+'">ดูทั้งหมด</button>':'')+'</article>';
      }).join('');
      element.innerHTML='<div class="wt-cal">'+
        '<div class="wt-cal-heading"><div><h2>ปฏิทินการทำงาน</h2><p>กะ เวลา และวันหยุดตามตารางงานของพนักงาน</p>'+
        (notice?'<p class="wt-cal-notice">'+esc(notice)+'</p>':'')+'</div></div>'+
        '<div class="wt-cal-filters">'+
        '<label>แผนก<select data-control="department">'+option('','ทุกแผนก',!state.department)+depts.map(d=>option(d.id,d.name+' ('+d.people.length+' คน)',state.department===d.id)).join('')+'</select></label>'+
        '<label>เดือน<select data-control="month">'+months.map((m,i)=>option(i+1,m,monthNumber===i+1)).join('')+'</select></label>'+
        '<label>ปี พ.ศ.<input data-control="year" type="number" min="2443" max="2743" step="1" value="'+(year+543)+'"></label>'+
        '<label>กะ / วันหยุด<select data-control="filter">'+filterOptions.map(([k,label])=>option(k,label,state.filter===k)).join('')+'</select></label>'+
        '</div><div class="wt-cal-actions"><span>ปฏิทินที่เลือก</span>'+button('calendar-print','พิมพ์')+button('calendar-pdf','ดาวน์โหลด PDF')+button('calendar-excel','ดาวน์โหลด Excel')+'</div>'+
        '<div class="wt-cal-legend" aria-label="คำอธิบายสี">'+legends.map(g=>'<span style="'+tone(g,colors)+'"><i></i>'+esc(groupTitle(g))+'</span>').join('')+
        (!legends.some(g=>g.kind==='off')?'<span style="'+tone({kind:'off'},colors)+'"><i></i>Day Off</span>':'')+'</div>'+
        '<div class="wt-cal-grid">'+weekdays.map(w=>'<div class="wt-cal-weekday">'+w+'</div>').join('')+cells+'</div>'+
        '<section class="wt-cal-detail" tabindex="-1"><h3>รายละเอียดวันที่ '+esc(Number(state.date.slice(8))+' '+monthTitle(state.month))+'</h3>'+
        (!state.detailOpen?'<p>เลือกวันที่เพื่อดูรายชื่อพนักงานตามกะ</p>':selected?.groups.length?'<div class="wt-cal-detail-groups">'+selected.groups.map(g=>groupHtml(g,colors,showDept,Infinity)).join('')+'</div>':'<p>ไม่มีรายการตามตัวกรองที่เลือก</p>')+'</section>'+
        '<section class="wt-cal-directory"><h2>รายชื่อพนักงานแยกแผนก</h2><p>กดชื่อแผนกเพื่อขยายหรือยุบรายชื่อ</p>'+
        '<div class="wt-cal-actions"><label>ขอบเขตรายชื่อ<select data-control="scope">'+option('selected','แผนกที่เลือก',state.scope==='selected')+option('all','ทุกแผนก',state.scope==='all')+'</select></label>'+
        button('people-print','พิมพ์')+button('people-pdf','ดาวน์โหลด PDF')+button('people-excel','ดาวน์โหลด Excel')+'</div>'+
        (visibleDepts.length?visibleDepts.map(d=>'<details class="wt-cal-department" data-dept="'+esc(d.id)+'"'+(state.openDepartments.has(d.id)?' open':'')+'><summary><b>'+esc(d.name)+'</b><span>'+d.people.length+' คน</span></summary>'+
          (d.people.length?'<ul>'+d.people.map(p=>'<li><span>'+esc(p.code||'—')+'</span> '+esc(p.name)+'</li>').join('')+'</ul>':'<p>ไม่มีพนักงานในแผนกนี้</p>')+'</details>').join(''):'<p>ยังไม่มีข้อมูลแผนก</p>')+
        '</section><p class="wt-cal-message" role="status" aria-live="polite"></p></div>';
    }
    function report(message) {const out=element.querySelector('.wt-cal-message');if(out)out.textContent=message;}
    function actions(action) {
      const deptName=state.department?(depts.find(d=>d.id===state.department)?.name||'แผนกที่เลือก'):'ทุกแผนก';
      const filterName=filterOptions.find(([key])=>key===state.filter)?.[1]||'';
      const title='ปฏิทินการทำงาน '+monthTitle(state.month)+' · '+deptName+(state.filter?' · '+filterName:'');
      const print=(heading,body)=>root.WorkTimeHR.printHtml(heading,body,()=>report('กรุณาอนุญาตหน้าต่างพิมพ์'));
      const scoped=state.scope==='all'?depts:visibleDepts;
      const peopleTitle='รายชื่อพนักงาน · '+(state.scope==='all'?'ทุกแผนก':deptName);
      if(action==='calendar-print')print(title,'<style>@page{size:A4 landscape;margin:8mm}td{font-size:8pt}</style>'+calendarPrint(visible,title,colors,!state.department));
      if(action==='calendar-pdf')calendarPdf(visible,title,colors,!state.department);
      if(action==='calendar-excel')exportExcel(calendarRows(visible),'ปฏิทินการทำงาน_'+state.month+'_'+deptName);
      if(action==='people-print')print(peopleTitle,employeePrint(scoped,peopleTitle));
      if(action==='people-pdf')root.WorkTimeHR.downloadPdf(peopleTitle,employeeRows(scoped).slice(1).map(r=>[r[0],r[1]+' · '+r[2]]),peopleTitle,true);
      if(action==='people-excel')exportExcel(employeeRows(scoped),peopleTitle);
    }
    // The element is reused when data changes. Replace its handlers on every mount.
    if(element._wtCalendarHandlers) {
      for(const [type,handler,capture] of element._wtCalendarHandlers)element.removeEventListener(type,handler,capture);
    }
    function onChange(e) {
      const control=e.target.dataset.control;if(!control)return;
      if(control==='department'){state.department=e.target.value;state.filter='';}
      if(control==='filter')state.filter=e.target.value;
      if(control==='scope')state.scope=e.target.value;
      if(control==='month'||control==='year') {
        const year=control==='year'?Number(e.target.value)-543:+state.month.slice(0,4);
        const month=control==='month'?Number(e.target.value):+state.month.slice(5);
        const next=year+'-'+pad(month);
        if(!Number.isInteger(year)||!validMonth(next)){e.target.value=+state.month.slice(0,4)+543;report('กรุณาระบุปีที่ถูกต้อง');return;}
        state.month=next;state.date=todayISO().startsWith(next)?todayISO():next+'-01';
      }
      draw();element.querySelector('[data-control="'+control+'"]')?.focus();
    }
    function onClick(e) {
      const action=e.target.closest('[data-action]')?.dataset.action;
      if(action){try{actions(action);}catch(error){report(error.message||'ส่งออกไม่สำเร็จ');}return;}
      if(e.target.closest('[data-control],summary'))return;
      const date=e.target.closest('[data-open-day]')?.dataset.openDay||e.target.closest('[data-date]')?.dataset.date;
      if(date) {
        state.date=date;state.detailOpen=true;draw();
        const detail=element.querySelector('.wt-cal-detail');detail?.focus({preventScroll:true});
        detail?.scrollIntoView({behavior:'smooth',block:'nearest'});
      }
    }
    function onToggle(e) {
      const d=e.target;if(!element.contains(d)||!d.matches('details[data-dept]'))return;
      if(d.open)state.openDepartments.add(d.dataset.dept);else state.openDepartments.delete(d.dataset.dept);
    }
    element._wtCalendarHandlers=[['change',onChange,false],['click',onClick,false],['toggle',onToggle,true]];
    for(const [type,handler,capture] of element._wtCalendarHandlers)element.addEventListener(type,handler,capture);
    draw();
  }
  root.WorkTimeCalendar={mount,buildMonth,filterDays,departments,normalizeDay,timeLabel,colorMap,calendarRows,employeeRows,workbookBytes,weekRows,indexBy};
})(globalThis);
