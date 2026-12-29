/* Local demo scheduling. No network or storage access. */
(function(root){
  'use strict';
  const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
  function normalizeDate(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
    const year=Number(value.slice(0,4));
    const iso=year>=2500&&year<=2800?String(year-543)+value.slice(4):value;
    return valid(iso)?iso:'';
  }
  const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
  const week=d=>add(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7));
  const range=(a,b)=>{if(!valid(a)||!valid(b)||a>b)return [];const out=[];for(let d=a;d<=b&&out.length<367;d=add(d,1))out.push(d);return out;};
  const dates=row=>Array.isArray(row?.fields?.dates)?[...new Set(row.fields.dates.map(normalizeDate).filter(Boolean))]:[];
  const approved=r=>r.status==='อนุมัติ'||r.status==='approved';
  const pending=r=>r.status==='รออนุมัติ'||r.status==='pending';
  const id=r=>r.employeeId||r.employee_id;
  const type=r=>r.type||r.request_type;
  const stamp=r=>String(r.reviewedAt||r.reviewed_at||r.createdAt||r.created_at||'');
  function departmentHasCoverage(members,requesterId,canWork){
    return members.length===1||members.some(person=>person.id!==requesterId&&canWork(person));
  }
  function dayOff(rows,person,date,weeklyForDate){
    if(!valid(date))return false;
    const relevant=rows.filter(r=>id(r)===person&&approved(r)&&(type(r)==='weekly_day_off'||type(r)==='offday_change'))
      .map((r,i)=>({r,i})).sort((a,b)=>stamp(a.r).localeCompare(stamp(b.r))||a.i-b.i).map(x=>x.r);
    // An approved flexible selection replaces the recurring pattern for its week.
    const selectedWeek=relevant.some(r=>type(r)==='weekly_day_off'&&dates(r).some(d=>week(d)===week(date)));
    let off=!selectedWeek&&(weeklyForDate(date)||[]).map(Number).includes(new Date(date+'T12:00:00Z').getUTCDay());
    for(const r of relevant){
      if(type(r)==='weekly_day_off'&&dates(r).includes(date))off=true;
      if(type(r)==='offday_change'){
        if(normalizeDate(r.fields?.offDate)===date)off=false;
        if(normalizeDate(r.fields?.workDate)===date)off=true;
      }
    }
    return off;
  }
  function swapProblem(rows,person,from,to,weeklyForDate){
    if(!valid(from)||!valid(to)||from===to)return 'กรุณาเลือกวันหยุดเดิมและวันที่หยุดใหม่ที่ต่างกัน';
    if(!dayOff(rows,person,from,weeklyForDate))return 'วันที่เลือกยังไม่ใช่วันหยุดที่ได้รับอนุมัติ';
    if(dayOff(rows,person,to,weeklyForDate))return 'วันที่ต้องการหยุดใหม่เป็น Day Off อยู่แล้ว';
    if(rows.some(r=>id(r)===person&&pending(r)&&(
      type(r)==='offday_change'&&[r.fields?.offDate,r.fields?.workDate].map(normalizeDate).some(d=>d===from||d===to)||
      type(r)==='weekly_day_off'&&dates(r).some(d=>d===from||d===to)
    )))return 'วันที่นี้มีคำขอวันหยุดหรือคำขอสลับวันหยุดอยู่แล้ว';
    return '';
  }
  function weeklyProblem(rows,person,chosen,weeklyForDate,excludeId=''){
    if(!chosen.length||chosen.some(d=>!valid(d))||new Set(chosen).size!==chosen.length)return 'กรุณาเลือกวันที่หยุดให้ถูกต้องและไม่ซ้ำกัน';
    const others=rows.filter(r=>r.id!==excludeId);
    if(others.some(r=>id(r)===person&&approved(r)&&type(r)==='weekly_day_off'&&dates(r).some(d=>chosen.includes(d))))
      return 'วันที่นี้เคยได้รับอนุมัติแล้ว กรุณาใช้คำขอสลับวันหยุด';
    if(chosen.some(d=>dayOff(others,person,d,weeklyForDate)&&others.some(r=>id(r)===person&&approved(r)&&
      (type(r)==='weekly_day_off'&&dates(r).includes(d)||type(r)==='offday_change'&&r.fields?.workDate===d))))
      return 'วันที่เลือกเป็น Day Off อยู่แล้ว';
    if(others.some(r=>id(r)===person&&pending(r)&&(type(r)==='weekly_day_off'&&dates(r).some(d=>chosen.includes(d))||
      type(r)==='offday_change'&&[r.fields?.offDate,r.fields?.workDate].some(d=>chosen.includes(d)))))return 'วันที่นี้มีคำขอวันหยุดหรือคำขอสลับวันหยุดอยู่แล้ว';
    // The demo stores a recurring weekday pattern, not a numeric entitlement.
    // Use its size as the limit for each submitted weekly selection.
    const limit=Math.max(0,...chosen.map(d=>(weeklyForDate(d)||[]).length));
    if(limit&&chosen.length>limit)return 'จำนวนวันหยุดเกินสิทธิ์วันหยุดประจำสัปดาห์ที่กำหนด';
    return '';
  }
  root.WorkTimeFlexDemo={valid,normalizeDate,add,week,range,dates,dayOff,swapProblem,weeklyProblem,departmentHasCoverage};
})(globalThis);
