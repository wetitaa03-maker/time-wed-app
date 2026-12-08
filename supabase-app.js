(() => {
  'use strict';
  const root = document.getElementById('supabaseApp');
  const cfg = window.WORKTIME_SUPABASE_CONFIG;
  const sdk = window.supabase;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bangkokDate = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const dateText = value => value ? new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeZone:'Asia/Bangkok'}).format(new Date(`${value}T12:00:00+07:00`)) : '—';
  const timeText = value => value ? new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Bangkok'}).format(new Date(value)) : '—';
  const roleIsHr = profile => ['hr','admin'].includes(profile?.app_role);
  const statusTh = value => ({pending:'รออนุมัติ',approved:'อนุมัติ',rejected:'ไม่อนุมัติ',cancelled:'ยกเลิก'})[value] || value;
  const showMessage = (target, message, type='') => { const el = document.querySelector(target); if (!el) return; el.textContent = message || ''; el.className = `sb-status${type ? ` ${type}` : ''}`; el.hidden = !message; };
  let client, session, profile, employee, activeView='home', loading=false, activeShiftDepartmentId='', editingDisciplineId='', editingAttendanceId='', announcementPopupShownForSession=false;
  let employees=[], attendance=[], leaves=[], teamLeaveCalendar=[], departments=[], approvalRequests=[], announcements=[], shifts=[], shiftAssignments=[], payrollRecords=[], compensation=[], companySettings=null, leaveEntitlements=[], announcementReads=[], disciplinaryRecords=[];
  let approvalsAvailable=false, announcementsAvailable=false, payrollAvailable=false, settingsAvailable=false, employeeExtrasAvailable=false, leaveExtrasAvailable=false, entitlementsAvailable=false, announcementReadsAvailable=false, disciplineAvailable=false, editingAnnouncementId='', editingEmployeeId='';
  const approvalLabels={ot:'ทำงานล่วงเวลา (OT)',ot_workday:'ขอโอทีวันทำงาน',ot_holiday:'ขอโอทีวันหยุด',holiday_work:'ขอทำงานวันหยุด',outside_work:'ขออนุมัติทำงานนอกสถานที่',time_certification:'ขอรับรองสถานที่และเวลาทำงานนอกสถานที่',expense_transport:'เบิกค่ารถหรือค่าพาหนะ',expense_meal:'เบิกค่าอาหารและเครื่องดื่ม',expense_entertain:'เบิกค่า Entertain',expense_event:'เบิกค่า Event',expense_other:'เบิกค่าใช้จ่ายอื่น ๆ',time_adjust:'ปรับปรุงเวลาเข้า–ออก',shift_change:'เปลี่ยนกะทำงาน',offday_change:'เปลี่ยนกะวันหยุด',document:'ขอเอกสารบริษัท',special_earning:'ขอเงินได้พิเศษหรือรางวัล',profile_change:'ขอแก้ไขข้อมูลส่วนตัว'};
  const approvalFieldLabels={date:'วันที่',startTime:'เวลาเริ่ม',endTime:'เวลาสิ้นสุด',workLocation:'สถานที่ทำงาน',workStartTime:'เวลาเริ่มงาน',workEndTime:'เวลาเลิกงาน',workAssignment:'งานหรือภารกิจ',amount:'จำนวนเงิน',expenseDescription:'รายละเอียดค่าใช้จ่าย',requestedCheckIn:'เวลาเข้าใหม่',requestedCheckOut:'เวลาออกใหม่',effectiveMonth:'เดือนที่เริ่มมีผล',requestedShift:'กะที่ขอ',offDayOne:'วันหยุดวันแรก',offDayTwo:'วันหยุดวันที่สอง',documentType:'ประเภทเอกสาร',documentCopies:'จำนวนชุด',neededBy:'วันที่ต้องการ',earningType:'ประเภทรายได้',earningBase:'ฐานคำนวณ',earningRate:'อัตรา (%)',calculatedAmount:'ยอดคำนวณ',field:'ข้อมูลที่ต้องการแก้ไข',value:'ข้อมูลใหม่'};

  function errorText(error) {
    const message = String(error?.message || error || 'เกิดข้อผิดพลาด');
    if (/failed to fetch|networkerror/i.test(message)) return 'ติดต่อ Supabase ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตและการตั้งค่า URL';
    if (/relation .* does not exist|schema cache/i.test(message)) return 'ยังไม่ได้ติดตั้ง schema ของฐานข้อมูล หรือยังไม่ได้รีเฟรช Data API';
    if (/PGRST202|function .* does not exist|could not find the function/i.test(`${error?.code||''} ${message}`)) return 'ฟีเจอร์นี้ยังไม่พร้อมในฐานข้อมูล กรุณาติดตั้ง migration ล่าสุดและรีเฟรช Data API';
    if (/invalid login credentials/i.test(message)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    if (/row-level security|permission denied/i.test(message)) return 'ฐานข้อมูลปฏิเสธสิทธิ์ กรุณาตรวจสอบ migration และ RLS policies';
    return message;
  }

  function renderLogin(message='') {
    root.innerHTML=`<div class="sb-shell"><section class="sb-card sb-entry"><div class="sb-brand"><div class="sb-mark">W</div><div><h1>WorkTime</h1><p>Vandee Online · ระบบลงเวลาพนักงาน</p></div></div><h2>เลือกทางเข้าใช้งาน</h2><p class="sb-subtle">เลือกโหมดที่ต้องการ ระบบจริงและระบบทดลองใช้ข้อมูลคนละชุด</p><div id="sbEntryMessage" class="sb-status error" ${message?'':'hidden'}>${esc(message)}</div><div class="sb-entry-grid"><button class="sb-entry-choice" id="sbRealEntry" type="button"><span class="sb-entry-tag">ระบบจริง</span><b>เข้าสู่ระบบบริษัท</b><span>ใช้บัญชีอีเมลและรหัสผ่านที่บริษัทลงทะเบียน ข้อมูลจะบันทึกกับ Supabase</span><span class="sb-entry-action">ไปที่ระบบจริง <span aria-hidden="true">→</span></span></button><button class="sb-entry-choice demo" id="sbDemoBtn" type="button"><span class="sb-entry-tag">ระบบทดลอง</span><b>ทดลองใช้ข้อมูลตัวอย่าง</b><span>เลือกบัญชีสาธิตเพื่อดูหน้าจอตามบทบาท ข้อมูลทดลองอยู่ในเบราว์เซอร์นี้</span><span class="sb-entry-action">ไปที่ระบบทดลอง <span aria-hidden="true">→</span></span></button></div><p class="sb-footer-note">ระบบทดลองและระบบจริงแยกข้อมูลออกจากกัน ความสามารถบางส่วนยังอยู่ระหว่างทำให้เท่ากัน</p></section></div>`;
    root.querySelector('#sbRealEntry').addEventListener('click',()=>renderRealLogin());
    root.querySelector('#sbDemoBtn').addEventListener('click',enterDemo);
  }

  function renderRealLogin(message='') {
    root.innerHTML = `<div class="sb-shell"><section class="sb-card sb-login"><div class="sb-brand"><div class="sb-mark">W</div><div><h1>WorkTime</h1><p>Vandee Online · ระบบจริง</p></div></div><h2>เข้าสู่ระบบบริษัท</h2><p class="sb-subtle">ใช้บัญชีที่บริษัทลงทะเบียนไว้กับระบบ</p><div id="sbLoginMessage" class="sb-status error" ${message?'':'hidden'}>${esc(message)}</div><form id="sbLoginForm"><label for="sbEmail">อีเมล</label><input class="sb-input" id="sbEmail" type="email" autocomplete="username" required><label for="sbPassword">รหัสผ่าน</label><input class="sb-input" id="sbPassword" type="password" autocomplete="current-password" required><button class="sb-button" style="width:100%;margin-top:18px" type="submit">เข้าสู่ระบบ</button></form><button class="sb-button secondary" id="sbBackToEntry" style="width:100%;margin-top:10px" type="button">กลับไปเลือกทางเข้า</button></section></div>`;
    root.querySelector('#sbLoginForm').addEventListener('submit', signIn);
    root.querySelector('#sbBackToEntry').addEventListener('click',renderLogin);
  }

  function enterDemo() {
    const demoLogin=document.getElementById('demoLogin'),appShell=document.getElementById('appShell');
    document.body.classList.remove('supabase-mode');
    document.body.classList.add('demo-mode');
    root.hidden=true; appShell.hidden=true; demoLogin.hidden=false;
    if(!demoLogin.querySelector('#returnToEntry')) {
      const button=document.createElement('button');
      button.type='button'; button.id='returnToEntry'; button.className='button ghost';
      button.textContent='กลับไปเลือกทางเข้า';
      button.addEventListener('click',()=>{document.body.classList.remove('demo-mode');document.body.classList.add('supabase-mode');demoLogin.hidden=true;appShell.hidden=true;root.hidden=false;renderLogin();});
      const form=demoLogin.querySelector('#demoLoginForm');
      form.insertBefore(button,form.querySelector('button[type="submit"]'));
    }
  }

  function shell() {
    const hr = roleIsHr(profile);
    const item=(key,label,icon)=>`<button class="nav-link${activeView===key?' active':''}" data-view="${key}"><span aria-hidden="true">${icon}</span>${label}</button>`;
    const menu=hr
      ? `${item('home','ภาพรวม','▦')}${item('attendance','ลงเวลาเข้า-ออก','◷')}${item('team','จัดการพนักงาน','♙')}${item('discipline','หนังสือเตือนและการลงโทษ','▤')}${item('shifts','จัดการกะ','◷')}${item('calendar','ตารางวันหยุดพนักงาน','▦')}${item('leave','คำขออนุมัติ','▣')}${item('requests','คำขออื่น ๆ','▧')}${item('history','ประวัติการลงเวลา','▤')}${item('reports','รายงาน','▧')}${item('payroll','สลิปและเงินเดือน','฿')}${item('announcements','จัดการประกาศ','▣')}${item('settings','ตั้งค่าระบบ','⚙')}`
      : `${item('home','หน้าแรกของฉัน','⌂')}${item('employeeDashboard','Dashboard ของฉัน','▤')}${item('attendance','ลงเวลาเข้า-ออก','◷')}${item('calendar','ตารางวันหยุดแผนก','▦')}${item('profile','โปรไฟล์ของฉัน','♙')}${item('leave','คำขอลา','▣')}${item('requests','คำขออนุมัติ','▧')}${item('history','ประวัติของฉัน','▤')}${item('hrNotices','แจ้งเตือนจาก HR','🔔')}${item('announcements','ประกาศข่าวสาร','▣')}${item('payroll','สลิปเงินเดือน','฿')}`;
    root.innerHTML = `<div class="app-shell sb-app-shell"><aside class="sidebar" id="sbSidebar"><a class="brand" href="#home"><span class="brand-mark">W</span><span><b>WorkTime</b><small>ระบบลงเวลาพนักงาน</small><small>Vandee Online</small></span></a><div class="side-caption">เมนูหลัก</div><nav class="nav-list" aria-label="เมนูหลัก">${menu}</nav><div class="sidebar-foot"><div class="storage-icon">▣</div><b>เชื่อมต่อฐานข้อมูลกลาง</b><p>ข้อมูลของบริษัทอ่านและบันทึกผ่าน Supabase ตามสิทธิ์บัญชี</p><button class="text-button" id="sbSignOutSide" type="button">ออกจากระบบ</button></div></aside><main class="main-area"><header class="topbar"><button class="icon-button menu-toggle" id="sbMenuToggle" type="button" aria-label="เปิดเมนู">☰</button><div><div class="breadcrumb">${hr?'ระบบจัดการ':'พื้นที่พนักงาน'} <span>/</span> <b id="sbBreadcrumb">${activeView==='home'?(hr?'ภาพรวม':'หน้าแรกของฉัน'):activeView}</b></div><div class="top-title" id="sbTopTitle">${hr?'ระบบจัดการ':'พื้นที่พนักงาน'}</div></div><div class="topbar-right"><span class="top-user-name">${esc(profile.full_name)}</span><div class="avatar" aria-hidden="true">${esc(String(profile.full_name||'W').trim().slice(0,1))}</div><button class="button ghost" id="sbSignOut" type="button">ออกจากระบบ</button></div></header><div class="content"><div id="sbGlobalMessage" class="sb-status" hidden></div><div id="sbView"></div><p class="sb-footer-note">ข้อมูลในหน้านี้อ่านและบันทึกกับ Supabase โดยตรง · โหมดทดลองใช้ข้อมูลแยกจากระบบจริง</p></div></main></div>`;
    root.querySelector('#sbSignOut').addEventListener('click', signOut);
    root.querySelector('#sbSignOutSide').addEventListener('click', signOut);
    root.querySelector('#sbMenuToggle').addEventListener('click',()=>root.querySelector('#sbSidebar').classList.toggle('open'));
    root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { activeView=button.dataset.view; renderView(); root.querySelector('#sbSidebar').classList.remove('open'); }));
    renderView();
    maybeShowUnreadAnnouncements();
  }

  function maybeShowUnreadAnnouncements() {
    if(roleIsHr(profile)||!announcementReadsAvailable||announcementPopupShownForSession||!employee)return;
    const now=Date.now(),unread=announcements.filter(row=>row.status==='published'&&(!row.display_start||new Date(row.display_start).getTime()<=now)&&(!row.display_end||new Date(row.display_end).getTime()>=now)&&!announcementReads.some(item=>item.announcement_id===row.id&&item.employee_id===employee.id));
    if(!unread.length)return;announcementPopupShownForSession=true;
    const dialog=document.createElement('dialog');dialog.className='sb-announcement-dialog';dialog.setAttribute('aria-labelledby','sbAnnouncementPopupTitle');
    let index=0;
    const paint=()=>{const row=unread[index];dialog.innerHTML=`<div class="sb-announcement-popup"><div class="sb-eyebrow">ประกาศจากบริษัท · ${index+1}/${unread.length}</div><h2 id="sbAnnouncementPopupTitle">${esc(row.title)}</h2><p class="sb-subtle">${dateText(String(row.display_start||row.created_at||'').slice(0,10))}</p><div class="sb-announcement-popup-body">${esc(row.content)}</div>${row.attachments?.length?`<div>${renderAnnouncementFiles(row.attachments)}</div>`:''}<div class="sb-action-row"><button class="sb-button" type="button" data-popup-ack>รับทราบ${index<unread.length-1?'และถัดไป':''}</button><button class="sb-button secondary" type="button" data-popup-close>ปิดไว้ก่อน</button><button class="sb-button secondary" type="button" data-popup-list>ดูรายการทั้งหมด</button></div><div class="sb-status" id="sbPopupMessage" hidden></div></div>`;dialog.querySelector('[data-popup-ack]').addEventListener('click',async()=>{if(loading)return;setLoading(true);try{const {error}=await client.from('announcement_reads').insert({company_id:profile.company_id,announcement_id:row.id,employee_id:employee.id});if(error&&error.code!=='23505')throw error;announcementReads.push({company_id:profile.company_id,announcement_id:row.id,employee_id:employee.id,read_at:new Date().toISOString()});index++;if(index>=unread.length){dialog.close();showMessage('#sbGlobalMessage','รับทราบประกาศทั้งหมดแล้ว','success');}else paint();}catch(error){showMessage('#sbPopupMessage',errorText(error),'error');}finally{setLoading(false);}});dialog.querySelector('[data-popup-close]').addEventListener('click',()=>dialog.close());dialog.querySelector('[data-popup-list]').addEventListener('click',()=>{dialog.close();activeView='hrNotices';renderView();root.querySelectorAll('.nav-link').forEach(button=>button.classList.toggle('active',button.dataset.view==='hrNotices'));});};
    root.append(dialog);paint();dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
  }

  async function loadUserContext() {
    const {data:{user},error:userError}=await client.auth.getUser();
    if (userError || !user) { session=null; profile=null; employee=null; renderLogin(); return; }
    session=user;
    const {data:p,error:pError}=await client.from('profiles').select('user_id,company_id,full_name,app_role,active').eq('user_id',user.id).maybeSingle();
    if (pError) throw pError;
    if (!p) {
      await client.auth.signOut();
      renderLogin('บัญชี Supabase นี้มีอยู่แล้ว แต่ยังไม่ได้เชื่อมกับโปรไฟล์ WorkTime กรุณาให้ผู้ดูแลระบบเพิ่มแถว profiles และเชื่อมกับข้อมูลพนักงานก่อนเข้าสู่ระบบ');
      return;
    }
    if (!p.active) {
      await client.auth.signOut();
      renderLogin('พบบัญชี WorkTime แล้ว แต่โปรไฟล์ถูกปิดใช้งาน กรุณาให้ HR หรือผู้ดูแลระบบเปิดใช้งานบัญชี');
      return;
    }
    profile=p;
    const {data:e,error:eError}=await client.from('employees').select('id,company_id,department_id,employee_code,full_name,nickname,position,employee_type,start_date,status,user_id').eq('user_id',user.id).maybeSingle();
    if (eError) throw eError;
    employee=e;
    if (!roleIsHr(p) && (!e || e.status!=='active')) { await client.auth.signOut(); profile=null; session=null; employee=null; renderLogin('บัญชี WorkTime เปิดใช้งานแล้ว แต่ยังไม่มีข้อมูลพนักงานที่ active เชื่อมกับบัญชีนี้ กรุณาให้ HR ตรวจ user_id ใน profiles และ employees ให้ตรงกัน และตรวจสถานะพนักงาน'); return; }
    await reloadData();
    shell();
  }

  async function reloadData() {
    const today=bangkokDate();
    const queries=[
      loadEmployeeRows(),
      client.from('attendance').select('id,employee_id,work_date,clock_in_at,clock_out_at,source').gte('work_date',`${today.slice(0,4)}-01-01`).order('work_date',{ascending:false}).limit(5000),
      client.from('attendance').select('id,employee_id,work_date,clock_in_at,clock_out_at,source').is('clock_out_at',null),
      loadLeaveRows(),
      client.from('departments').select('id,name').order('name'),
      client.from('approval_requests').select('id,company_id,employee_id,request_type,fields,details,attachments,status,reviewed_by,reviewed_at,review_reason,result_attachments,document_completed_at,document_completed_by,created_at,updated_at').order('created_at',{ascending:false}).limit(200),
      client.from('announcements').select('id,company_id,title,content,image_url,related_start,related_end,related_start_time,related_end_time,display_start,display_end,status,attachments,created_by,updated_by,created_at,updated_at').order('display_start',{ascending:false}).limit(200),
      client.from('shifts').select('id,company_id,name,work_start,work_end,late_grace_minutes,active').order('name'),
      client.from('employee_shifts').select('id,company_id,employee_id,shift_id,effective_from,effective_to').order('effective_from',{ascending:false}),
      client.from('payroll_records').select('id,company_id,employee_id,pay_period,version,base_salary,special_earnings,gross_income,prepared_by,created_at').order('pay_period',{ascending:false}).limit(500),
      client.from('employee_compensation').select('employee_id,monthly_salary,currency_code'),
      client.from('company_settings').select('company_id,settings,annual_leave_quota').maybeSingle(),
      client.rpc('employee_leave_calendar'),
      client.from('leave_entitlements').select('id,company_id,employee_id,leave_year,leave_type,total_days,updated_at').order('leave_year',{ascending:false}),
      client.from('announcement_reads').select('company_id,announcement_id,employee_id,read_at'),
      roleIsHr(profile)?client.from('disciplinary_records').select('id,company_id,employee_id,incident_date,record_type,subject,details,action_taken,status,attachments,acknowledged_at,created_by,updated_by,created_at,updated_at').order('incident_date',{ascending:false}).limit(500):Promise.resolve({data:[],error:null})
    ];
    const results=await Promise.all(queries);
    const requiredBad=results.slice(0,5).find(result=>result.error); if (requiredBad) throw requiredBad.error;
    const approvalResult=results[5],announcementResult=results[6],payrollResult=results[9],settingsResult=results[11],calendarResult=results[12],entitlementResult=results[13],readResult=results[14],disciplineResult=results[15],missingTable=error=>error&&/PGRST205|42P01|could not find the table|relation .* does not exist/i.test(`${error.code||''} ${error.message||''}`);
    if(calendarResult.error&&/PGRST202|42883|could not find the function|function .* does not exist/i.test(`${calendarResult.error.code||''} ${calendarResult.error.message||''}`))teamLeaveCalendar=[];
    else if(calendarResult.error)throw calendarResult.error;else teamLeaveCalendar=calendarResult.data||[];
    if(missingTable(approvalResult.error)){approvalsAvailable=false;approvalRequests=[];}else if(approvalResult.error)throw approvalResult.error;else{approvalsAvailable=true;approvalRequests=approvalResult.data||[];}
    if(missingTable(announcementResult.error)){announcementsAvailable=false;announcements=[];}else if(announcementResult.error)throw announcementResult.error;else{announcementsAvailable=true;announcements=announcementResult.data||[];}
    if(missingTable(payrollResult.error)){payrollAvailable=false;payrollRecords=[];}else if(payrollResult.error)throw payrollResult.error;else{payrollAvailable=true;payrollRecords=payrollResult.data||[];}
    if(missingTable(settingsResult.error)){settingsAvailable=false;companySettings=null;}else if(settingsResult.error)throw settingsResult.error;else{settingsAvailable=true;companySettings=settingsResult.data||null;}
    if(missingTable(entitlementResult.error)){entitlementsAvailable=false;leaveEntitlements=[];}else if(entitlementResult.error)throw entitlementResult.error;else{entitlementsAvailable=true;leaveEntitlements=entitlementResult.data||[];}
    if(missingTable(readResult.error)){announcementReadsAvailable=false;announcementReads=[];}else if(readResult.error)throw readResult.error;else{announcementReadsAvailable=true;announcementReads=readResult.data||[];}
    if(missingTable(disciplineResult.error)){disciplineAvailable=false;disciplinaryRecords=[];}else if(disciplineResult.error)throw disciplineResult.error;else{disciplineAvailable=roleIsHr(profile);disciplinaryRecords=disciplineResult.data||[];}
    employees=results[0].data||[]; attendance=[...(results[1].data||[])];
    const seenAttendance=new Set(attendance.map(row=>row.id));
    (results[2].data||[]).forEach(row=>{if(!seenAttendance.has(row.id))attendance.push(row);});
    leaves=results[3].data||[]; departments=results[4].data||[]; shifts=results[7].data||[]; shiftAssignments=results[8].data||[]; compensation=results[10].data||[];
    const departmentNames=new Map(departments.map(row=>[row.id,row.name])),salaryByEmployee=new Map(compensation.map(row=>[row.employee_id,row.monthly_salary]));
    employees=employees.map(row=>({...row,department_name:departmentNames.get(row.department_id)||'',monthly_salary:salaryByEmployee.get(row.id)??null}));
    if (!roleIsHr(profile)) {
      employees=employees.filter(row=>row.id===employee.id);
      attendance=attendance.filter(row=>row.employee_id===employee.id);
      leaves=leaves.filter(row=>row.employee_id===employee.id);
      leaveEntitlements=leaveEntitlements.filter(row=>row.employee_id===employee.id);
      payrollRecords=payrollRecords.filter(row=>row.employee_id===employee.id);
      compensation=[];
    }
    employee=employees.find(row=>row.id===employee?.id)||employee;
  }

  async function loadLeaveRows() {
    const extended='id,company_id,employee_id,leave_type,start_date,end_date,duration_part,reason,attachments,status,decided_by,decided_at,decision_note,created_at,updated_at';
    const base='id,company_id,employee_id,leave_type,start_date,end_date,reason,status,decided_by,decided_at,decision_note,created_at,updated_at';
    const first=await client.from('leave_requests').select(extended).order('created_at',{ascending:false}).limit(200);
    if(first.error&&/PGRST204|42703|column .* does not exist|schema cache/i.test(`${first.error.code||''} ${first.error.message||''}`)){leaveExtrasAvailable=false;return client.from('leave_requests').select(base).order('created_at',{ascending:false}).limit(200);}
    if(!first.error)leaveExtrasAvailable=true;
    return first;
  }

  async function loadEmployeeRows() {
    const extended='id,company_id,department_id,employee_code,full_name,nickname,age,position,employee_type,start_date,status,user_id,work_start,work_end,shift_name,work_mode,phone,emergency_phone';
    const base='id,company_id,department_id,employee_code,full_name,nickname,position,employee_type,start_date,status,user_id';
    const first=await client.from('employees').select(extended).order('full_name');
    if(first.error&&/PGRST204|42703|column .* does not exist|schema cache/i.test(`${first.error.code||''} ${first.error.message||''}`)){employeeExtrasAvailable=false;return client.from('employees').select(base).order('full_name');}
    if(!first.error)employeeExtrasAvailable=true;
    return first;
  }

  function renderView() {
    const view=root.querySelector('#sbView'); if(!view)return;
    const viewLabels={home:roleIsHr(profile)?'ภาพรวม':'หน้าแรกของฉัน',employeeDashboard:'Dashboard ของฉัน',attendance:'ลงเวลาเข้า-ออก',profile:'โปรไฟล์ของฉัน',history:roleIsHr(profile)?'ประวัติการลงเวลา':'ประวัติของฉัน',leave:roleIsHr(profile)?'คำขออนุมัติ':'คำขอลา',calendar:roleIsHr(profile)?'ตารางวันหยุดพนักงาน':'ตารางวันหยุดแผนก',requests:'คำขออนุมัติ',hrNotices:'แจ้งเตือนจาก HR',announcements:roleIsHr(profile)?'จัดการประกาศ':'ประกาศข่าวสาร',payroll:roleIsHr(profile)?'สลิปและเงินเดือน':'สลิปเงินเดือน',team:'จัดการพนักงาน',discipline:'หนังสือเตือนและการลงโทษ',shifts:'จัดการกะ',reports:'รายงาน',settings:'ตั้งค่าระบบ'};
    root.querySelectorAll('.nav-link[data-view]').forEach(button=>button.classList.toggle('active',button.dataset.view===activeView));
    const label=viewLabels[activeView]||viewLabels.home;root.querySelector('#sbBreadcrumb').textContent=label;root.querySelector('#sbTopTitle').textContent=label;
    if(activeView==='attendance'){renderAttendanceView(view);return;}
    if(activeView==='discipline'){renderDisciplineView(view);return;}
    if(activeView==='employeeDashboard'&&!roleIsHr(profile)){renderEmployeeDashboardView(view);return;}
    if(activeView==='hrNotices'&&!roleIsHr(profile)){renderEmployeeNoticesView(view);return;}
    if(activeView==='leave') { renderLeaveView(view); return; }
    if(activeView==='profile'&&!roleIsHr(profile)) { renderProfileView(view); return; }
    if(activeView==='requests') { renderApprovalsView(view); return; }
    if(activeView==='announcements') { renderAnnouncementsView(view); return; }
    if(activeView==='history') { renderHistoryView(view); return; }
    if(activeView==='calendar') { renderCalendarView(view); return; }
    if(activeView==='payroll') { renderPayrollView(view); return; }
    if(activeView==='shifts'&&roleIsHr(profile)) { renderShiftsView(view); return; }
    if(activeView==='settings'&&roleIsHr(profile)) { renderSettingsView(view); return; }
    if(activeView==='reports'&&roleIsHr(profile)) { renderReportsView(view); return; }
    if(activeView==='team' && roleIsHr(profile)) { renderTeamView(view); return; }
    renderHomeView(view);
  }

  function renderProfileView(view) {
    if(!employee){view.innerHTML='<section class="sb-card"><h1>โปรไฟล์ของฉัน</h1><div class="sb-status error">ไม่พบระเบียนพนักงานที่เชื่อมกับบัญชีนี้</div></section>';return;}
    const days=employee.start_date?Math.max(0,Math.floor((new Date(`${bangkokDate()}T12:00:00+07:00`)-new Date(`${employee.start_date}T12:00:00+07:00`))/86400000)):null;
    const years=days==null?null:`${Math.floor(days/365)} ปี ${Math.floor((days%365)/30)} เดือน`;
    const grouped=new Map();for(const row of leaves){const item=grouped.get(row.leave_type)||{total:0,pending:0,approved:0,used:0};item.total++;if(row.status==='pending')item.pending++;if(row.status==='approved'){item.approved++;item.used+=leaveDurationDays(row);}grouped.set(row.leave_type,item);}
    const salary=employee.monthly_salary==null?'ไม่มีข้อมูลเงินเดือนในระบบ':currency(employee.monthly_salary);
    view.innerHTML=`<div class="sb-profile"><header class="sb-profile-heading"><div><div class="sb-eyebrow">ข้อมูลบัญชีที่เข้าสู่ระบบ</div><h1>โปรไฟล์ของฉัน</h1><p>ข้อมูลจากระเบียนพนักงานและบัญชีของคุณ</p></div></header><section class="sb-card"><h2>ข้อมูลส่วนตัว</h2><dl class="sb-profile-grid"><div><dt>ชื่อและนามสกุล</dt><dd>${esc(employee.full_name||profile.full_name||'ไม่มีข้อมูล')}</dd></div><div><dt>อีเมล</dt><dd>${esc(session?.email||'ไม่มีข้อมูล')}</dd></div><div><dt>เบอร์โทรศัพท์</dt><dd>${esc(employee.phone||'ไม่มีข้อมูล')}</dd></div><div><dt>เบอร์โทรฉุกเฉิน</dt><dd>${esc(employee.emergency_phone||'ไม่มีข้อมูล')}</dd></div></dl></section><section class="sb-card"><h2>ข้อมูลการจ้างงาน</h2><dl class="sb-profile-grid"><div><dt>ตำแหน่ง</dt><dd>${esc(employee.position||'ไม่มีข้อมูล')}</dd></div><div><dt>ประเภทพนักงาน</dt><dd>${esc(({permanent:'ประจำ',part_time:'พาร์ทไทม์',intern:'ฝึกงาน',contractor:'สัญญาจ้าง'})[employee.employee_type]||employee.employee_type||'ไม่มีข้อมูล')}</dd></div><div><dt>วันเริ่มงาน</dt><dd>${employee.start_date?dateText(employee.start_date):'ไม่มีข้อมูล'}</dd></div><div><dt>อายุงาน</dt><dd>${years||'ไม่มีข้อมูลวันเริ่มงาน'}</dd></div><div><dt>ฐานเงินเดือน</dt><dd>${esc(salary)}</dd></div></dl></section><section class="sb-card"><h2>สิทธิการลา</h2><p class="sb-subtle">ประวัติด้านล่างคำนวณจากคำขอที่บันทึกไว้ บัญชียอดสิทธิ์รายประเภทและกติกานับวันยังไม่ได้กำหนดในระบบ</p><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>ประเภท</th><th>คำขอทั้งหมด</th><th>อนุมัติแล้ว</th><th>ใช้ไป (วันปฏิทิน)</th><th>สิทธิ์ทั้งหมด / คงเหลือ</th></tr></thead><tbody>${[...grouped.entries()].map(([type,item])=>`<tr><td>${esc(type)}</td><td>${item.total}</td><td>${item.approved}</td><td>${item.used}</td><td>ยังไม่มีข้อมูลสิทธิ์</td></tr>`).join('')||'<tr><td colspan="5" class="sb-empty">ยังไม่มีประวัติคำขอลา</td></tr>'}</tbody></table></div><p class="sb-profile-note">จำนวนวันใช้ไปเป็นจำนวนวันปฏิทินจากคำขอที่อนุมัติ ไม่ได้หักวันหยุดหรือคำนวณตามกะ</p></section><section class="sb-card"><h2>สิทธิการขาดงาน</h2><div class="sb-status">ยังไม่มีข้อมูลสิทธิ์หรือยอดขาดงานในระบบ ขณะนี้มีบันทึกลงเวลาของบัญชีนี้ ${attendance.length} รายการ ซึ่งไม่เพียงพอสำหรับสรุปจำนวนวันขาดงาน</div></section></div>`;
    const personal=view.querySelector('.sb-profile .sb-card');
    personal?.insertAdjacentHTML('beforeend',`<p class="sb-subtle">หากต้องการแก้ไขชื่อ อีเมล หรือเบอร์ติดต่อ กรุณาส่งคำขอให้ HR ตรวจสอบ</p><form class="sb-form" id="sbProfileChangeForm"><label for="sbProfileChangeField">ข้อมูลที่ต้องการแก้ไข</label><select class="sb-input" id="sbProfileChangeField" required><option value="full_name">ชื่อและนามสกุล</option><option value="email">อีเมล</option><option value="phone">เบอร์โทรติดต่อ</option><option value="emergency_phone">เบอร์โทรฉุกเฉิน</option></select><label for="sbProfileChangeValue">ข้อมูลใหม่ที่ต้องการ</label><input class="sb-input" id="sbProfileChangeValue" maxlength="200" required><label for="sbProfileChangeDetails">รายละเอียดเพิ่มเติม (ถ้ามี)</label><textarea class="sb-input" id="sbProfileChangeDetails" maxlength="1000" rows="2"></textarea><div id="sbProfileChangeMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอแก้ไขข้อมูลให้ HR</button></form>`);
    personal?.querySelector('#sbProfileChangeForm')?.addEventListener('submit',submitProfileChangeRequest);
  }

  function renderHomeView(view) {
    const hr=roleIsHr(profile),today=bangkokDate(),mine=employee?attendance.filter(row=>row.employee_id===employee.id&&row.work_date===today):[],open=employee?attendance.find(row=>row.employee_id===employee.id&&!row.clock_out_at):null,todayRecord=mine[0],todayRows=attendance.filter(row=>row.work_date===today),pending=leaves.filter(row=>row.status==='pending').length+approvalRequests.filter(row=>row.status==='pending').length;
    const clockTitle=open?'กำลังทำงาน':todayRecord?'วันนี้ลงเวลาครบแล้ว':'ยังไม่ได้ลงเวลาเข้า';
    const clockDetail=open?`ลงเวลาเข้า ${timeText(open.clock_in_at)} น. · วันที่ ${dateText(open.work_date)}`:todayRecord?`เข้า ${timeText(todayRecord.clock_in_at)} น. · ออก ${timeText(todayRecord.clock_out_at)} น.`:'บันทึกเวลาโดยใช้นาฬิกาฐานข้อมูล Supabase';
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>${hr?'ภาพรวมวันนี้':'การลงเวลาของฉัน'}</h2><div class="sb-subtle">${dateText(today)}</div>${hr?`<div class="sb-stat-row" style="margin-top:16px"><div class="sb-stat"><b>${employees.filter(e=>e.status==='active').length}</b><span>พนักงานที่ active</span></div><div class="sb-stat"><b>${todayRows.length}</b><span>ลงเวลาแล้ววันนี้</span></div><div class="sb-stat"><b>${pending}</b><span>คำขอรออนุมัติ</span></div></div>`:`<div class="sb-clock">${clockTitle}</div><p class="sb-subtle">${clockDetail}</p>${open?'<button class="sb-button" id="sbPunch">ลงเวลาออก</button>':todayRecord?'':'<button class="sb-button" id="sbPunch">ลงเวลาเข้า</button>'}`}</section><section class="sb-card"><h2>${hr?'คำขอลาล่าสุด':'ข้อมูลบัญชี'}</h2>${hr?renderLeaveTable(leaves.slice(0,6),employees,true):`<p><b>${esc(employee?.full_name||profile.full_name)}</b></p><p>${esc(employee?.employee_code||'')} · ${esc(employee?.position||'')}</p><p>${esc(employee?.department_name||'—')}</p><span class="sb-pill">${esc(profile.app_role)}</span>`}</section><section class="sb-card sb-wide"><h2>${hr?'ลงเวลาของทีมวันนี้':'ประวัติลงเวลาล่าสุด'}</h2>${renderAttendanceTable(hr?todayRows:attendance.slice(0,15),employees)}</section></div>`;
    view.querySelector('#sbPunch')?.addEventListener('click',()=>punch(open?'clock_out':'clock_in'));
    bindLeaveDecisions(view);
  }

  function renderAttendanceView(view) {
    const hr=roleIsHr(profile),today=bangkokDate(),selected=view.querySelector('#sbAttendanceDate')?.value||today,rows=attendance.filter(row=>row.work_date===selected).sort((a,b)=>String(a.clock_in_at||'').localeCompare(String(b.clock_in_at||''))),open=employee?attendance.find(row=>row.employee_id===employee.id&&!row.clock_out_at):null,ownToday=employee?attendance.find(row=>row.employee_id===employee.id&&row.work_date===today):null;
    if(hr){
      const active=employees.filter(person=>person.status==='active').length,checkedIn=rows.length,edit=rows.find(row=>row.id===editingAttendanceId);
      const editForm=edit?`<section class="sb-card sb-wide"><h2>แก้ไขเวลาลงงาน · ${esc(employees.find(person=>person.id===edit.employee_id)?.full_name||'พนักงาน')}</h2><form id="sbAttendanceCorrection" class="sb-form"><div class="sb-form-grid"><div><label for="sbCorrectionIn">เวลาเข้า</label><input class="sb-input" id="sbCorrectionIn" type="datetime-local" value="${esc(toLocalInput(edit.clock_in_at))}" required></div><div><label for="sbCorrectionOut">เวลาออก</label><input class="sb-input" id="sbCorrectionOut" type="datetime-local" value="${esc(toLocalInput(edit.clock_out_at))}"></div></div><label for="sbCorrectionReason">เหตุผลการแก้ไข</label><textarea class="sb-input" id="sbCorrectionReason" rows="2" maxlength="1000" required></textarea><div class="sb-status">การแก้ไขใช้ RPC ที่จำกัดสิทธิ์ HR และบันทึกค่าเดิม/ค่าใหม่พร้อมเหตุผลใน audit log</div><button class="sb-button" type="submit">บันทึกการแก้ไข</button> <button class="sb-button secondary" id="sbCorrectionCancel" type="button">ยกเลิก</button></form></section>`:'';
      view.innerHTML=`<div class="sb-grid"><section class="sb-card"><div class="sb-card-heading"><div><h2>ภาพรวมการลงเวลา</h2><p class="sb-subtle">ข้อมูลเวลาอ่านจาก Supabase · ${dateText(selected)}</p></div><label class="sb-date-filter" for="sbAttendanceDate">วันที่<input class="sb-input" id="sbAttendanceDate" type="date" value="${esc(selected)}"></label></div><div class="sb-stat-row"><div class="sb-stat"><b>${active}</b><span>พนักงานที่ปฏิบัติงาน</span></div><div class="sb-stat"><b>${checkedIn}</b><span>มีรายการลงเวลาในวันที่เลือก</span></div><div class="sb-stat"><b>${rows.filter(row=>!row.clock_out_at).length}</b><span>ยังไม่มีเวลาออก</span></div></div></section><section class="sb-card"><h2>ลงเวลาแทนพนักงาน</h2><p class="sb-subtle">บันทึกด้วยบัญชี HR และเก็บผู้ทำรายการใน audit log</p><label for="sbHrPunchEmployee">พนักงาน</label><select class="sb-input" id="sbHrPunchEmployee">${employees.filter(person=>person.status==='active').map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select><div class="sb-action-row" style="margin-top:12px"><button class="sb-button" id="sbHrPunchIn" type="button">ลงเวลาเข้า</button><button class="sb-button secondary" id="sbHrPunchOut" type="button">ลงเวลาออก</button></div><p class="sb-subtle">ต้องติดตั้ง migration 202611240001 เพื่อเปิด RPC ที่บันทึก audit</p></section>${editForm}<section class="sb-card sb-wide"><div class="sb-card-heading"><h2>รายการลงเวลาประจำวัน</h2><button class="sb-button secondary" id="sbAttendanceExport" type="button">ส่งออก CSV</button></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>พนักงาน</th><th>เข้า</th><th>ออก</th><th>ดำเนินการ</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${dateText(row.work_date)}</td><td>${esc(employees.find(person=>person.id===row.employee_id)?.full_name||'พนักงาน')}</td><td>${timeText(row.clock_in_at)}</td><td>${timeText(row.clock_out_at)}</td><td><button class="sb-button secondary" data-attendance-edit="${esc(row.id)}" type="button">แก้ไขเวลา</button>${!row.clock_out_at?` <button class="sb-button" data-attendance-out="${esc(row.employee_id)}" type="button">ลงเวลาออกแทน</button>`:''}</td></tr>`).join('')||'<tr><td colspan="5" class="sb-empty">ยังไม่มีรายการลงเวลา</td></tr>'}</tbody></table></div></section></div>`;
      view.querySelector('#sbAttendanceDate').addEventListener('change',()=>{editingAttendanceId='';renderAttendanceView(view);});view.querySelector('#sbAttendanceExport').addEventListener('click',()=>exportAttendanceCsv(rows));
      view.querySelector('#sbHrPunchIn').addEventListener('click',()=>hrRecordAttendance(view.querySelector('#sbHrPunchEmployee').value,'clock_in'));view.querySelector('#sbHrPunchOut').addEventListener('click',()=>hrRecordAttendance(view.querySelector('#sbHrPunchEmployee').value,'clock_out'));
      view.querySelectorAll('[data-attendance-out]').forEach(button=>button.addEventListener('click',()=>hrRecordAttendance(button.dataset.attendanceOut,'clock_out')));view.querySelectorAll('[data-attendance-edit]').forEach(button=>button.addEventListener('click',()=>{editingAttendanceId=button.dataset.attendanceEdit;renderAttendanceView(view);}));
      view.querySelector('#sbAttendanceCorrection')?.addEventListener('submit',saveAttendanceCorrection);view.querySelector('#sbCorrectionCancel')?.addEventListener('click',()=>{editingAttendanceId='';renderAttendanceView(view);});return;
    }
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>ลงเวลาเข้า-ออก</h2><div class="sb-subtle">${dateText(today)} · ${esc(employee?.department_name||'')}</div><div class="sb-clock">${open?'กำลังทำงาน':ownToday?'วันนี้ลงเวลาแล้ว':'ยังไม่ได้ลงเวลาเข้า'}</div><p class="sb-subtle">${open?`ลงเวลาเข้า ${timeText(open.clock_in_at)} น.`:ownToday?`เข้า ${timeText(ownToday.clock_in_at)} น. · ออก ${timeText(ownToday.clock_out_at)} น.`:'ระบบบันทึกเวลาโดยใช้นาฬิกาฐานข้อมูล Supabase'}</p>${open?'<button class="sb-button" id="sbPunch">ลงเวลาออก</button>':ownToday?'':'<button class="sb-button" id="sbPunch">ลงเวลาเข้า</button>'}</section><section class="sb-card"><h2>วิธีลงเวลา</h2><ol class="sb-steps"><li>ตรวจสอบบัญชีและวันที่ให้ถูกต้อง</li><li>กดลงเวลาเข้าเมื่อเริ่มงาน</li><li>กดลงเวลาออกเมื่อสิ้นสุดงาน</li><li>ดูรายการย้อนหลังได้จากเมนูประวัติของฉัน</li></ol></section><section class="sb-card sb-wide"><div class="sb-card-heading"><h2>ประวัติลงเวลาล่าสุด</h2><button class="sb-button secondary" data-open-view="history" type="button">ดูประวัติทั้งหมด</button></div>${renderAttendanceTable(attendance.filter(row=>row.employee_id===employee?.id).slice(0,10),employees)}</section></div>`;
    view.querySelector('#sbPunch')?.addEventListener('click',()=>punch(open?'clock_out':'clock_in'));view.querySelector('[data-open-view="history"]').addEventListener('click',()=>{activeView='history';renderView();});
  }

  async function hrRecordAttendance(employeeId,action) {
    if(!roleIsHr(profile)||!employeeId||loading)return;setLoading(true);
    try{const {error}=await client.rpc('hr_record_attendance',{p_employee_id:employeeId,p_action:action});if(error)throw error;editingAttendanceId='';await reloadData();renderView();showMessage('#sbGlobalMessage',action==='clock_in'?'บันทึกเวลาเข้าแทนพนักงานแล้ว':'บันทึกเวลาออกแทนพนักงานแล้ว','success');}
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  async function saveAttendanceCorrection(event) {
    event.preventDefault();if(!roleIsHr(profile)||loading||!editingAttendanceId)return;const form=event.currentTarget,rawIn=form.querySelector('#sbCorrectionIn').value,rawOut=form.querySelector('#sbCorrectionOut').value,reason=form.querySelector('#sbCorrectionReason').value.trim(),clockIn=new Date(rawIn),clockOut=rawOut?new Date(rawOut):null;
    if(!rawIn||Number.isNaN(clockIn.getTime())||(rawOut&&Number.isNaN(clockOut?.getTime()))||(clockOut&&clockOut<clockIn)||!reason){showMessage('#sbGlobalMessage','กรุณาตรวจเวลาเข้า เวลาออก และเหตุผลให้ถูกต้อง','error');return;}
    setLoading(true);try{const {error}=await client.rpc('hr_adjust_attendance',{p_attendance_id:editingAttendanceId,p_clock_in_at:clockIn.toISOString(),p_clock_out_at:clockOut?.toISOString()||null,p_reason:reason});if(error)throw error;editingAttendanceId='';await reloadData();renderView();showMessage('#sbGlobalMessage','แก้ไขเวลาและบันทึก audit log แล้ว','success');}
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  function renderDisciplineView(view) {
    if(!disciplineAvailable){view.innerHTML='<section class="sb-card"><h2>หนังสือเตือนและการลงโทษ</h2><div class="sb-status">เตรียมหน้าจอแล้ว · ติดตั้ง migration 202611240001_demo_parity_features.sql เพื่อเปิดการบันทึกแบบ HR-only พร้อม audit log</div></section>';return;}
    const current=disciplinaryRecords.find(row=>row.id===editingDisciplineId),activeEmployees=employees.filter(person=>person.status==='active');
    view.innerHTML=`<div class="sb-profile"><header class="sb-profile-heading"><div><div class="sb-eyebrow">การบริหารบุคลากร</div><h1>หนังสือเตือนและการลงโทษ</h1><p>รายการนี้เห็นได้เฉพาะ HR และทุกการเปลี่ยนแปลงถูกบันทึกใน audit log</p></div></header><section class="sb-card"><div class="sb-card-heading"><h2>${current?'แก้ไขรายการ':'บันทึกหนังสือเตือน'}</h2>${current?'<button class="sb-button secondary" id="sbDisciplineCancel" type="button">ยกเลิกการแก้ไข</button>':''}</div><form class="sb-form" id="sbDisciplineForm"><div class="sb-form-grid"><div><label for="sbDisciplineEmployee">พนักงาน</label><select class="sb-input" id="sbDisciplineEmployee" required>${activeEmployees.map(person=>`<option value="${esc(person.id)}" ${person.id===current?.employee_id?'selected':''}>${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select></div><div><label for="sbDisciplineDate">วันที่เกิดเหตุ</label><input class="sb-input" id="sbDisciplineDate" type="date" value="${esc(current?.incident_date||todayISO())}" required></div><div><label for="sbDisciplineType">ระดับ/ประเภท</label><select class="sb-input" id="sbDisciplineType" required>${[['verbal','ตักเตือนด้วยวาจา'],['written','หนังสือเตือน'],['final_written','หนังสือเตือนครั้งสุดท้าย'],['suspension','พักงาน'],['other','อื่น ๆ']].map(([value,label])=>`<option value="${value}" ${current?.record_type===value?'selected':''}>${label}</option>`).join('')}</select></div><div><label for="sbDisciplineStatus">สถานะเอกสาร</label><select class="sb-input" id="sbDisciplineStatus"><option value="draft" ${current?.status==='draft'?'selected':''}>ฉบับร่าง</option><option value="issued" ${current?.status==='issued'?'selected':''}>ออกเอกสารแล้ว</option><option value="closed" ${current?.status==='closed'?'selected':''}>ปิดรายการ</option></select></div></div><label for="sbDisciplineSubject">หัวข้อ</label><input class="sb-input" id="sbDisciplineSubject" maxlength="200" value="${esc(current?.subject||'')}" required><label for="sbDisciplineDetails">รายละเอียดเหตุการณ์</label><textarea class="sb-input" id="sbDisciplineDetails" rows="4" maxlength="12000" required>${esc(current?.details||'')}</textarea><label for="sbDisciplineAction">แนวทางแก้ไข/การดำเนินการ</label><textarea class="sb-input" id="sbDisciplineAction" rows="3" maxlength="4000">${esc(current?.action_taken||'')}</textarea><label for="sbDisciplineFiles">เอกสารประกอบ (สูงสุด 3 ไฟล์ รวมไม่เกิน 2 MB)</label><input class="sb-input" id="sbDisciplineFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple>${current?.attachments?.length?`<div>${renderAnnouncementFiles(current.attachments)}</div>`:''}<div id="sbDisciplineMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${current?'บันทึกการแก้ไข':'บันทึกฉบับร่าง'}</button></form></section><section class="sb-card"><h2>ประวัติรายการ</h2><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>พนักงาน</th><th>ประเภท</th><th>หัวข้อ</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>${disciplinaryRecords.map(row=>`<tr><td>${dateText(row.incident_date)}</td><td>${esc(activeEmployees.find(person=>person.id===row.employee_id)?.full_name||'พนักงาน')}</td><td>${esc(({verbal:'วาจา',written:'หนังสือเตือน',final_written:'เตือนครั้งสุดท้าย',suspension:'พักงาน',other:'อื่น ๆ'})[row.record_type]||row.record_type)}</td><td>${esc(row.subject)}</td><td>${esc(({draft:'ฉบับร่าง',issued:'ออกเอกสารแล้ว',acknowledged:'รับทราบแล้ว',closed:'ปิดรายการ'})[row.status]||row.status)}</td><td><button class="sb-button secondary" data-discipline-edit="${esc(row.id)}" type="button">แก้ไข</button> <button class="sb-button danger" data-discipline-delete="${esc(row.id)}" type="button">ลบ</button></td></tr>`).join('')||'<tr><td colspan="6" class="sb-empty">ยังไม่มีหนังสือเตือน</td></tr>'}</tbody></table></div></section></div>`;
    view.querySelector('#sbDisciplineForm').addEventListener('submit',saveDisciplineRecord);view.querySelector('#sbDisciplineCancel')?.addEventListener('click',()=>{editingDisciplineId='';renderDisciplineView(view);});
    view.querySelectorAll('[data-discipline-edit]').forEach(button=>button.addEventListener('click',()=>{editingDisciplineId=button.dataset.disciplineEdit;renderDisciplineView(view);view.querySelector('#sbDisciplineForm').scrollIntoView({behavior:'smooth',block:'start'});}));
    view.querySelectorAll('[data-discipline-delete]').forEach(button=>button.addEventListener('click',async()=>{if(!window.confirm('ลบรายการหนังสือเตือนนี้หรือไม่? การลบจะถูกบันทึกใน audit log'))return;setLoading(true);try{const {error}=await client.from('disciplinary_records').delete().eq('id',button.dataset.disciplineDelete);if(error)throw error;editingDisciplineId='';await reloadData();renderDisciplineView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ลบรายการแล้วและบันทึก audit log แล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}}));
  }

  async function saveDisciplineRecord(event) {
    event.preventDefault();if(!roleIsHr(profile)||loading)return;const form=event.currentTarget,id=editingDisciplineId,current=disciplinaryRecords.find(row=>row.id===id),record={company_id:profile.company_id,employee_id:form.querySelector('#sbDisciplineEmployee').value,incident_date:form.querySelector('#sbDisciplineDate').value,record_type:form.querySelector('#sbDisciplineType').value,subject:form.querySelector('#sbDisciplineSubject').value.trim(),details:form.querySelector('#sbDisciplineDetails').value.trim(),action_taken:form.querySelector('#sbDisciplineAction').value.trim(),status:form.querySelector('#sbDisciplineStatus').value,updated_by:session.id};if(!id)record.created_by=session.id;if(!record.employee_id||!record.incident_date||!record.subject||!record.details){showMessage('#sbDisciplineMessage','กรุณากรอกข้อมูลที่จำเป็นให้ครบ','error');return;}setLoading(true);try{const added=await readApprovalFiles(form.querySelector('#sbDisciplineFiles').files);if((current?.attachments?.length||0)+added.length>3)throw new Error('ไฟล์แนบรวมได้สูงสุด 3 ไฟล์');const bytes=[...(current?.attachments||[]),...added].reduce((sum,file)=>sum+Math.floor(String(file.data||'').length*.75),0);if(bytes>2*1024*1024)throw new Error('ไฟล์แนบรวมต้องไม่เกิน 2 MB');record.attachments=[...(current?.attachments||[]),...added];const result=id?await client.from('disciplinary_records').update(record).eq('id',id).select('id'):await client.from('disciplinary_records').insert(record).select('id');if(result.error)throw result.error;if(!result.data?.length)throw new Error('ไม่พบรายการ หรือไม่มีสิทธิ์ดำเนินการ');editingDisciplineId='';await reloadData();renderDisciplineView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',id?'บันทึกการแก้ไขและ audit log แล้ว':'บันทึกหนังสือเตือนฉบับร่างแล้ว','success');}catch(error){showMessage('#sbDisciplineMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderEmployeeDashboardView(view) {
    const month=view.querySelector('#sbEmployeeMonth')?.value||bangkokDate().slice(0,7),rows=attendance.filter(row=>row.employee_id===employee?.id&&String(row.work_date).slice(0,7)===month).sort((a,b)=>b.work_date.localeCompare(a.work_date)||String(b.clock_in_at||'').localeCompare(String(a.clock_in_at||''))),workedDays=new Set(rows.map(row=>row.work_date)).size,closed=rows.filter(row=>row.clock_out_at),hours=closed.reduce((sum,row)=>sum+Math.max(0,(new Date(row.clock_out_at)-new Date(row.clock_in_at))/3600000),0),monthLeaves=leaves.filter(row=>row.employee_id===employee?.id&&String(row.start_date).slice(0,7)<=month&&String(row.end_date).slice(0,7)>=month),pending=approvalRequests.filter(row=>row.employee_id===employee?.id&&row.status==='pending').length+monthLeaves.filter(row=>row.status==='pending').length,approved=monthLeaves.filter(row=>row.status==='approved').length;
    view.innerHTML=`<div class="sb-profile"><header class="sb-profile-heading sb-card-heading"><div><div class="sb-eyebrow">สรุปการทำงานส่วนบุคคล</div><h1>Dashboard ของฉัน</h1><p>${esc(employee?.full_name||profile.full_name)} · ข้อมูลจากบัญชี Supabase</p></div><label class="sb-date-filter" for="sbEmployeeMonth">เดือนที่แสดง<input class="sb-input" id="sbEmployeeMonth" type="month" value="${esc(month)}"></label></header><div class="sb-stat-row"><div class="sb-stat"><b>${workedDays}</b><span>วันที่มีรายการลงเวลา</span></div><div class="sb-stat"><b>${hours.toFixed(1)}</b><span>ชั่วโมงที่มีเวลาเข้าและออกครบ</span></div><div class="sb-stat"><b>${approved}</b><span>คำขอลาที่อนุมัติและทับเดือนนี้</span></div><div class="sb-stat"><b>${pending}</b><span>คำขอที่รอพิจารณา</span></div></div><section class="sb-card"><h2>ประวัติลงเวลาในเดือนที่เลือก</h2>${renderAttendanceTable(rows,employees)}</section><section class="sb-card"><h2>การขาดงาน</h2><p>ยังไม่แสดงยอดขาดงาน เนื่องจากต้องมีตารางกะ วันหยุดบริษัท และนโยบายคำนวณการขาดงานก่อน ระบบจะไม่อนุมานจากวันที่ไม่มีการลงเวลาเพียงอย่างเดียว</p></section></div>`;
    view.querySelector('#sbEmployeeMonth').addEventListener('change',()=>renderEmployeeDashboardView(view));
  }

  function renderEmployeeNoticesView(view) {
    if(roleIsHr(profile)){renderAnnouncementsView(view);return;}
    const ownApprovals=approvalRequests.filter(row=>row.employee_id===employee?.id).sort((a,b)=>String(b.updated_at||b.created_at).localeCompare(String(a.updated_at||a.created_at))),ownAnnouncements=announcements.filter(row=>row.status==='published'&&(!row.display_start||new Date(row.display_start)<=new Date())&&(!row.display_end||new Date(row.display_end)>=new Date())).sort((a,b)=>String(b.display_start||'').localeCompare(String(a.display_start||'')));
    view.innerHTML=`<div class="sb-profile"><header class="sb-profile-heading"><div><div class="sb-eyebrow">ข้อความและรายการที่ส่งถึงคุณ</div><h1>แจ้งเตือนจาก HR</h1><p>ติดตามผลคำขอและประกาศที่เกี่ยวข้องกับคุณ</p></div></header><section class="sb-card"><h2>ผลคำขอของฉัน</h2><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่ส่ง</th><th>ประเภท</th><th>สถานะ</th><th>เหตุผล/ผลพิจารณา</th></tr></thead><tbody>${ownApprovals.map(row=>`<tr><td>${dateText(String(row.created_at||'').slice(0,10))}</td><td>${esc(approvalLabels[row.request_type]||row.request_type)}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span></td><td>${esc(row.review_reason||row.details||'—')}</td></tr>`).join('')||'<tr><td colspan="4" class="sb-empty">ยังไม่มีผลคำขอจาก HR</td></tr>'}</tbody></table></div></section><section class="sb-card"><h2>ประกาศจากบริษัท</h2>${ownAnnouncements.map(row=>{const read=announcementReads.some(item=>item.announcement_id===row.id&&item.employee_id===employee?.id);return `<article class="sb-notice"><div class="sb-card-heading"><h3>${esc(row.title)}</h3><small>${dateText(String(row.display_start||row.created_at||'').slice(0,10))}</small></div><p>${esc(row.content)}</p>${row.attachments?.length?`<div>${renderAnnouncementFiles(row.attachments)}</div>`:''}<button class="sb-button ${read?'secondary':''}" type="button" data-announce-read="${esc(row.id)}" ${read||!announcementReadsAvailable?'disabled':''}>${read?'รับทราบแล้ว':'รับทราบ'}</button></article>`;}).join('')||'<div class="sb-empty">ยังไม่มีประกาศที่กำลังเผยแพร่</div>'}</section>${announcementReadsAvailable?'':'<div class="sb-status">การรับทราบประกาศต้องติดตั้ง migration 202611240001_demo_parity_features.sql ก่อน</div>'}</div>`;
    view.querySelectorAll('[data-announce-read]').forEach(button=>button.addEventListener('click',()=>acknowledgeAnnouncement(button.dataset.announceRead)));
  }

  async function acknowledgeAnnouncement(announcementId) {
    if(!employee?.id||!announcementReadsAvailable||loading)return;setLoading(true);
    try{const {error}=await client.from('announcement_reads').insert({company_id:profile.company_id,announcement_id:announcementId,employee_id:employee.id});if(error&&error.code!=='23505')throw error;await reloadData();renderEmployeeNoticesView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกการรับทราบประกาศแล้ว','success');}
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  function renderLeaveView(view) {
    const hr=roleIsHr(profile),year=Number(bangkokDate().slice(0,4)),ownEntitlements=leaveEntitlements.filter(row=>row.employee_id===employee?.id&&row.leave_year===year),balanceRows=(hr?leaveEntitlements.filter(row=>row.leave_year===year):ownEntitlements).map(row=>{const used=leaves.filter(item=>item.employee_id===row.employee_id&&item.leave_type===row.leave_type&&item.status==='approved').reduce((sum,item)=>sum+leaveDurationDays(item,year),0);return `<tr><td>${esc(employees.find(person=>person.id===row.employee_id)?.full_name||'ฉัน')}</td><td>${esc(row.leave_type)}</td><td>${Number(row.total_days).toFixed(2)}</td><td>${used.toFixed(2)}</td><td>${Math.max(0,Number(row.total_days)-used).toFixed(2)}</td></tr>`;}).join('');
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>${hr?'คำขอลาที่ต้องพิจารณา':'ส่งคำขอลา'}</h2>${hr?'<p class="sb-subtle">อนุมัติหรือไม่อนุมัติคำขอ พร้อมบันทึกเหตุผล</p>':`<form class="sb-form" id="sbLeaveForm"><label for="sbLeaveType">ประเภทการลา</label><select class="sb-input" id="sbLeaveType" required><option value="ลาป่วย">ลาป่วย</option><option value="ลากิจ">ลากิจ</option><option value="ลาพักร้อน">ลาพักร้อน</option><option value="ลาอื่น ๆ">ลาอื่น ๆ</option></select><label for="sbLeaveDuration">ระยะเวลา</label><select class="sb-input" id="sbLeaveDuration" ${leaveExtrasAvailable?'':'disabled'}><option value="full">เต็มวัน / หลายวัน</option><option value="morning">ครึ่งวันเช้า</option><option value="afternoon">ครึ่งวันบ่าย</option></select>${leaveExtrasAvailable?'':'<small class="sb-subtle">ครึ่งวันและไฟล์แนบจะเปิดเมื่อใช้ migration 202611240001_demo_parity_features.sql</small>'}<div class="sb-form-grid"><div><label for="sbLeaveStart">วันเริ่ม</label><input class="sb-input" id="sbLeaveStart" type="date" min="${todayISO()}" required></div><div><label for="sbLeaveEnd">วันสิ้นสุด</label><input class="sb-input" id="sbLeaveEnd" type="date" min="${todayISO()}" required></div></div><label for="sbLeaveReason">เหตุผล</label><textarea class="sb-input" id="sbLeaveReason" rows="3" maxlength="1000" required></textarea><label for="sbLeaveFiles">หลักฐาน (PDF, PNG, JPG, WebP · สูงสุด 3 ไฟล์ รวม 2 MB)</label><input class="sb-input" id="sbLeaveFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple ${leaveExtrasAvailable?'':'disabled'}><div id="sbLeaveMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอลา</button></form>`}</section><section class="sb-card"><h2>${hr?'สรุปสถานะ':'สถานะคำขอของฉัน'}</h2>${renderLeaveTable(leaves,employees,hr)}</section>${hr?`<section class="sb-card sb-wide"><h2>รายการทั้งหมด</h2>${renderLeaveTable(leaves,employees,true)}</section>`:''}<section class="sb-card sb-wide"><h2>สิทธิวันลาปี ${year}</h2>${entitlementsAvailable?`<div class="sb-table-wrap"><table class="sb-table"><thead><tr>${hr?'<th>พนักงาน</th>':''}<th>ประเภทการลา</th><th>สิทธิ์ (วัน)</th><th>ใช้แล้ว (วันปฏิทิน)</th><th>คงเหลือ (วัน)</th></tr></thead><tbody>${balanceRows||`<tr><td colspan="${hr?5:4}" class="sb-empty">${hr?'ยังไม่มีการกำหนดสิทธิวันลา':'HR ยังไม่ได้กำหนดสิทธิวันลาของคุณ'}</td></tr>`}</tbody></table></div>`:'<div class="sb-status">ยังไม่มีตารางสิทธิวันลาในฐานข้อมูล ให้ติดตั้ง migration 202611240001 ก่อนกำหนดสิทธิ์</div>'}</section></div>`;
    if(hr&&entitlementsAvailable){const panel=view.querySelectorAll('.sb-card')[view.querySelectorAll('.sb-card').length-1];panel?.insertAdjacentHTML('afterbegin',`<form class="sb-form sb-entitlement-form" id="sbEntitlementForm"><div class="sb-form-grid"><div><label for="sbEntitlementEmployee">พนักงาน</label><select class="sb-input" id="sbEntitlementEmployee" required>${employees.filter(person=>person.status==='active').map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select></div><div><label for="sbEntitlementType">ประเภทการลา</label><input class="sb-input" id="sbEntitlementType" maxlength="80" required placeholder="เช่น ลาพักร้อน"></div><div><label for="sbEntitlementYear">ปีสิทธิ์</label><input class="sb-input" id="sbEntitlementYear" type="number" min="2000" max="2200" value="${year}" required></div><div><label for="sbEntitlementDays">สิทธิ์ (วัน)</label><input class="sb-input" id="sbEntitlementDays" type="number" min="0" max="366" step="0.5" required></div></div><button class="sb-button" type="submit">บันทึกสิทธิ์วันลา</button></form>`);}
    const duration=view.querySelector('#sbLeaveDuration'),start=view.querySelector('#sbLeaveStart'),end=view.querySelector('#sbLeaveEnd');duration?.addEventListener('change',()=>{const half=duration.value!=='full';end.disabled=half;end.required=!half;if(half&&start.value)end.value=start.value;});start?.addEventListener('change',()=>{if(duration?.value!=='full')end.value=start.value;else{end.min=start.value;if(end.value&&end.value<start.value)end.value=start.value;}});
    view.querySelector('#sbEntitlementForm')?.addEventListener('submit',saveLeaveEntitlement);
    view.querySelector('#sbLeaveForm')?.addEventListener('submit',submitLeave);
    bindLeaveDecisions(view);
  }

  function leaveDurationDays(row,year=null) {
    let start=row.start_date,end=row.end_date;if(year){start=start<`${year}-01-01`?`${year}-01-01`:start;end=end>`${year}-12-31`?`${year}-12-31`:end;}
    if(end<start)return 0;if((row.duration_part==='morning'||row.duration_part==='afternoon')&&row.start_date===row.end_date)return 0.5;
    const first=new Date(`${start}T12:00:00Z`),last=new Date(`${end}T12:00:00Z`);
    return Math.max(0,Math.floor((last-first)/86400000)+1);
  }

  async function saveLeaveEntitlement(event) {
    event.preventDefault();if(!roleIsHr(profile)||!entitlementsAvailable||loading)return;const form=event.currentTarget,total=Number(form.querySelector('#sbEntitlementDays').value),year=Number(form.querySelector('#sbEntitlementYear').value),employeeId=form.querySelector('#sbEntitlementEmployee').value,leaveType=form.querySelector('#sbEntitlementType').value.trim();if(!employeeId||!leaveType||!Number.isFinite(total)||total<0||total>366||year<2000||year>2200){showMessage('#sbGlobalMessage','กรุณาตรวจสอบพนักงาน ประเภท วันสิทธิ์ และปี','error');return;}setLoading(true);try{const {error}=await client.from('leave_entitlements').upsert({company_id:profile.company_id,employee_id:employeeId,leave_year:year,leave_type:leaveType,total_days:total,updated_by:session.id,updated_at:new Date().toISOString()},{onConflict:'employee_id,leave_year,leave_type'});if(error)throw error;await reloadData();renderLeaveView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกสิทธิ์วันลาแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function approvalFieldSpec(type) {
    if(type==='profile_change')return [['field','ข้อมูลที่ต้องการแก้ไข','text'],['value','ข้อมูลใหม่ที่ต้องการ','text']];
    if(type==='ot')return [['date','วันที่ทำงาน','date'],['startTime','เวลาเริ่ม','time'],['endTime','เวลาสิ้นสุด','time']];
    if(['ot_workday','ot_holiday','holiday_work'].includes(type))return [['date','วันที่ทำงาน','date'],['startTime','เวลาเริ่ม','time'],['endTime','เวลาสิ้นสุด','time']];
    if(['outside_work','time_certification'].includes(type))return [['date','วันที่ทำงาน','date'],['workLocation','สถานที่ทำงาน','text'],['workStartTime','เวลาเริ่มงาน','time'],['workEndTime','เวลาเลิกงาน','time'],['workAssignment','งานหรือภารกิจ','text']];
    if(type.startsWith('expense_'))return [['date','วันที่','date'],['amount','จำนวนเงิน (บาท)','number'],['expenseDescription','รายละเอียดค่าใช้จ่าย','text']];
    if(type==='time_adjust')return [['date','วันที่ต้องการแก้ไข','date'],['requestedCheckIn','เวลาเข้าใหม่ (ถ้ามี)','time'],['requestedCheckOut','เวลาออกใหม่ (ถ้ามี)','time']];
    if(type==='shift_change')return [['effectiveMonth','เดือนที่เริ่มมีผล','month'],['requestedShift','กะที่ต้องการ','text']];
    if(type==='offday_change')return [['effectiveMonth','เดือนที่เริ่มมีผล','month'],['offDayOne','วันหยุดวันที่ 1 (เช่น จันทร์)','text'],['offDayTwo','วันหยุดวันที่ 2 (เช่น อังคาร)','text']];
    if(type==='document')return [['documentType','ประเภทเอกสาร','text'],['documentCopies','จำนวนชุด','number'],['neededBy','ต้องการภายในวันที่','date']];
    if(type==='special_earning')return [['date','วันที่','date'],['earningType','ประเภทรายได้','text'],['earningBase','ฐานคำนวณ (บาท)','number'],['earningRate','อัตรา (%)','number']];
    return [];
  }

  async function submitProfileChangeRequest(event) {
    event.preventDefault(); if(loading||!employee?.id||roleIsHr(profile))return;
    const form=event.currentTarget,field=form.querySelector('#sbProfileChangeField').value,value=form.querySelector('#sbProfileChangeValue').value.trim();
    if(!value){showMessage('#sbProfileChangeMessage','กรุณากรอกข้อมูลใหม่ที่ต้องการ','error');return;}
    setLoading(true);
    try {
      const {error}=await client.from('approval_requests').insert({company_id:profile.company_id,employee_id:employee.id,request_type:'profile_change',fields:{field,value},details:form.querySelector('#sbProfileChangeDetails').value.trim(),attachments:[],status:'pending'});
      if(error)throw error;
      await reloadData();renderProfileView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ส่งคำขอแก้ไขข้อมูลให้ HR แล้ว','success');
    } catch(error) { showMessage('#sbProfileChangeMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function renderApprovalsView(view) {
    const hr=roleIsHr(profile);
    if(!approvalsAvailable){view.innerHTML='<section class="sb-card"><h2>คำขออนุมัติ</h2><div class="sb-status error">ตารางคำขออนุมัติยังไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const fields=`<div class="sb-form-grid" id="sbApprovalFields"></div>`;
    view.innerHTML=`<div class="sb-grid">${hr?'':`<section class="sb-card"><h2>ส่งคำขอใหม่</h2><form class="sb-form" id="sbApprovalForm"><label for="sbApprovalType">ประเภทคำขอ</label><select class="sb-input" id="sbApprovalType" required>${Object.entries(approvalLabels).map(([value,label])=>`<option value="${value}">${esc(label)}</option>`).join('')}</select>${fields}<label for="sbApprovalDetails">รายละเอียดเพิ่มเติม</label><textarea class="sb-input" id="sbApprovalDetails" maxlength="2000" rows="3"></textarea><label for="sbApprovalFiles">ไฟล์แนบ (สูงสุด 4 ไฟล์, 2 MB รวม)</label><input class="sb-input" id="sbApprovalFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple><div id="sbApprovalMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอ</button></form></section>`}<section class="sb-card ${hr?'sb-wide':''}"><h2>${hr?'คำขอจากพนักงาน':'คำขอของฉัน'}</h2>${renderApprovalTable(approvalRequests,hr)}</section></div>`;
    if(!hr){const type=view.querySelector('#sbApprovalType');type.addEventListener('change',()=>renderApprovalFields(view.querySelector('#sbApprovalFields'),type.value));renderApprovalFields(view.querySelector('#sbApprovalFields'),type.value);view.querySelector('#sbApprovalForm').addEventListener('submit',submitApprovalRequest);}
    bindApprovalDecisions(view);
  }

  function renderApprovalFields(container,type) {
    container.innerHTML=approvalFieldSpec(type).map(([name,label,inputType])=>`<div><label for="sbApproval_${name}">${esc(label)}</label><input class="sb-input" id="sbApproval_${name}" name="${name}" type="${inputType}" ${inputType==='number'?'min="0" step="0.01"':''}></div>`).join('');
  }

  function renderApprovalTable(rows,canReview) {
    const fileLinks=(files,label)=>{
      const links=(files||[]).map(file=>['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)&&String(file.data||'').startsWith(`data:${file.type};base64,`)?`<a href="${esc(file.data)}" target="_blank" rel="noopener">เปิด ${esc(file.name||'ไฟล์แนบ')} ↗</a>`:'').filter(Boolean);
      return links.length?`<small class="sb-subtle"><br>${esc(label)}: ${links.join(' · ')}</small>`:'';
    };
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>ประเภท</th><th>รายละเอียดและเอกสาร</th><th>สถานะ</th><th>ส่งเมื่อ</th>${canReview?'<th>พิจารณา</th>':''}</tr></thead><tbody>${rows.map(row=>{
      const fields=row.fields||{},summary=Object.entries(fields).filter(([,value])=>value!==''&&value!=null).map(([key,value])=>`${approvalFieldLabels[key]||key}: ${value}`).join(' · '),employeeFiles=row.attachments||[],resultFiles=row.result_attachments||[],isDocument=row.request_type==='document';
      const resultUpload=canReview&&isDocument&&row.status==='approved'?`<div class="sb-result-upload"><input class="sb-input" type="file" data-approval-result-files="${esc(row.id)}" accept=".pdf,image/png,image/jpeg,image/webp" multiple><small>แนบเอกสาร HR ตอบกลับ (สูงสุด 4 ไฟล์รวม, 2 MB)</small></div>`:'';
      const decisions=row.status==='pending'?`<button class="sb-button" data-approval-approve="${esc(row.id)}">อนุมัติ</button> <button class="sb-button danger" data-approval-reject="${esc(row.id)}">ไม่อนุมัติ</button>`:'—';
      return `<tr><td>${esc(approvalLabels[row.request_type]||row.request_type)}</td><td>${esc(summary||row.details||'—')}${row.details?`<small class="sb-subtle"><br>รายละเอียด/เหตุผล: ${esc(row.details)}</small>`:''}${fileLinks(employeeFiles,'ไฟล์จากพนักงาน')}${fileLinks(resultFiles,'เอกสารจาก HR')}${resultUpload}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span>${row.review_reason?`<small class="sb-subtle"><br>${esc(row.review_reason)}</small>`:''}</td><td>${dateText(String(row.created_at||'').slice(0,10))}</td>${canReview?`<td>${decisions}</td>`:''}</tr>`;
    }).join('')||`<tr><td colspan="${canReview?5:4}" class="sb-empty">ยังไม่มีคำขอ</td></tr>`}</tbody></table></div>`;
  }

  async function readApprovalFiles(fileList) {
    const files=[...fileList];
    if(files.length>4||files.some(file=>!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)))throw new Error('แนบได้สูงสุด 4 ไฟล์ เฉพาะ PDF, PNG, JPG หรือ WebP');
    const size=files.reduce((total,file)=>total+file.size,0); if(size>2*1024*1024)throw new Error('ไฟล์แนบรวมต้องไม่เกิน 2 MB');
    return Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,type:file.type,data:reader.result});reader.onerror=()=>reject(new Error('อ่านไฟล์แนบไม่สำเร็จ'));reader.readAsDataURL(file);}))); 
  }

  async function submitApprovalRequest(event) {
    event.preventDefault(); if(loading||!employee?.id)return;
    const form=event.currentTarget,type=form.querySelector('#sbApprovalType').value,fields={};
    form.querySelectorAll('[name]').forEach(input=>{fields[input.name]=input.value;});
    if(['ot','ot_workday','ot_holiday','holiday_work'].includes(type)){if(!fields.date||!fields.startTime||!fields.endTime||fields.startTime===fields.endTime){showMessage('#sbApprovalMessage','กรุณาระบุวันที่ เวลาเริ่ม และเวลาสิ้นสุดให้ครบ','error');return;}const [sh,sm]=fields.startTime.split(':').map(Number),[eh,em]=fields.endTime.split(':').map(Number);let minutes=eh*60+em-(sh*60+sm);if(minutes<0)minutes+=1440;if(minutes<=0||minutes>18*60){showMessage('#sbApprovalMessage','ตรวจสอบช่วงเวลา OT (สูงสุด 18 ชั่วโมงต่อคำขอ)','error');return;}}
    if(['outside_work','time_certification'].includes(type)&&(!fields.date||!fields.workLocation||!fields.workStartTime||!fields.workEndTime||!fields.workAssignment||fields.workEndTime<=fields.workStartTime)){showMessage('#sbApprovalMessage','กรุณาระบุวันที่ สถานที่ เวลาเริ่ม–เลิก และภารกิจให้ครบ โดยเวลาเลิกต้องอยู่หลังเวลาเริ่ม','error');return;}
    if(type==='time_adjust'&&!fields.requestedCheckIn&&!fields.requestedCheckOut){showMessage('#sbApprovalMessage','ระบุเวลาเข้าใหม่หรือเวลาออกใหม่อย่างน้อยหนึ่งรายการ','error');return;}
    if(type==='offday_change'&&fields.offDayOne===fields.offDayTwo){showMessage('#sbApprovalMessage','วันหยุดสองวันต้องไม่ซ้ำกัน','error');return;}
    if(type==='special_earning')fields.calculatedAmount=(Number(fields.earningBase)||0)*(Number(fields.earningRate)||0)/100;
    setLoading(true);
    try {
      const attachments=await readApprovalFiles(form.querySelector('#sbApprovalFiles').files);
      const {error}=await client.from('approval_requests').insert({company_id:profile.company_id,employee_id:employee.id,request_type:type,fields,details:form.querySelector('#sbApprovalDetails').value.trim(),attachments,status:'pending'});
      if(error)throw error;
      await reloadData();renderApprovalsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ส่งคำขอแล้ว','success');
    } catch(error) { showMessage('#sbApprovalMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function bindApprovalDecisions(container) {
    container.querySelectorAll('[data-approval-approve],[data-approval-reject]').forEach(button=>button.addEventListener('click',async()=>{
      if(!roleIsHr(profile)||loading)return;
      const approved=button.hasAttribute('data-approval-approve'),id=button.dataset.approvalApprove||button.dataset.approvalReject;
      let review_reason=null;
      if(!approved){review_reason=window.prompt('ระบุเหตุผลที่ไม่อนุมัติ');if(review_reason===null)return;if(!review_reason.trim()){showMessage('#sbGlobalMessage','กรุณาระบุเหตุผล','error');return;}}
      setLoading(true);
      try {
        const {data,error}=await client.from('approval_requests').update({status:approved?'approved':'rejected',reviewed_by:session.id,reviewed_at:new Date().toISOString(),review_reason}).eq('id',id).eq('status','pending').select('id');
        if(error)throw error;
        if(!data?.length){showMessage('#sbGlobalMessage','คำขอนี้ถูกดำเนินการไปแล้ว กรุณาโหลดรายการใหม่','error');await reloadData();renderView();return;}
        await reloadData();renderView();showMessage('#sbGlobalMessage',approved?'อนุมัติคำขอแล้ว':'บันทึกผลไม่อนุมัติแล้ว','success');
      } catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
      finally{setLoading(false);}
    }));
    container.querySelectorAll('[data-approval-result-files]').forEach(input=>input.addEventListener('change',async()=>{
      if(!roleIsHr(profile)||loading||!input.files?.length)return;
      const id=input.dataset.approvalResultFiles,row=approvalRequests.find(item=>item.id===id);
      if(!row||row.request_type!=='document'||row.status!=='approved')return;
      setLoading(true);
      try{
        const added=await readApprovalFiles(input.files),employeeFiles=row.attachments||[],existing=row.result_attachments||[],all=[...employeeFiles,...existing,...added],bytes=all.reduce((sum,file)=>sum+Math.floor(String(file.data||'').length*.75),0);
        if(all.length>4||bytes>2*1024*1024)throw new Error('ไฟล์จากพนักงานและ HR รวมกันได้สูงสุด 4 ไฟล์และ 2 MB');
        const {data,error}=await client.from('approval_requests').update({result_attachments:[...existing,...added],document_completed_at:new Date().toISOString(),document_completed_by:session.id}).eq('id',id).eq('status','approved').select('id');
        if(error)throw error;
        if(!data?.length)throw new Error('คำขอนี้เปลี่ยนสถานะแล้ว กรุณาโหลดรายการใหม่');
        await reloadData();renderApprovalsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','แนบเอกสารตอบกลับให้พนักงานแล้ว','success');
      }catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
      finally{setLoading(false);input.value='';}
    }));
  }

  function renderAnnouncementsView(view) {
    if(!announcementsAvailable){view.innerHTML='<section class="sb-card"><h2>ประกาศ</h2><div class="sb-status error">ตารางประกาศยังไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const hr=roleIsHr(profile),now=new Date(),items=announcements.filter(item=>item.status==='published'&&new Date(item.display_start)<=now&&new Date(item.display_end)>=now);
    if(!hr){view.innerHTML=`<section class="sb-card"><h2>ประกาศจากบริษัท</h2>${items.map(item=>`<article class="sb-card" style="margin:12px 0">${/^https?:\/\//i.test(item.image_url||'')?`<img src="${esc(item.image_url)}" alt="ภาพประกอบประกาศ" style="max-width:100%;border-radius:10px">`:''}<h2>${esc(item.title)}</h2><p class="sb-subtle">เผยแพร่ ${dateText(String(item.display_start).slice(0,10))}${item.related_start?` · กิจกรรม ${dateText(item.related_start)}${item.related_end&&item.related_end!==item.related_start?` – ${dateText(item.related_end)}`:''}${item.related_start_time?` เวลา ${esc(String(item.related_start_time).slice(0,5))}${item.related_end_time?`–${esc(String(item.related_end_time).slice(0,5))}`:''}`:''}`:''}</p><p>${esc(item.content).replace(/\n/g,'<br>')}</p>${renderAnnouncementFiles(item.attachments)}</article>`).join('')||'<div class="sb-empty">ขณะนี้ไม่มีประกาศ</div>'}</section>`;return;}
    const edited=announcements.find(item=>item.id===editingAnnouncementId);
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>${edited?'แก้ไขประกาศ':'สร้างประกาศ'}</h2><form class="sb-form" id="sbAnnouncementForm"><label for="sbAnnouncementTitle">หัวข้อ</label><input class="sb-input" id="sbAnnouncementTitle" maxlength="200" required value="${esc(edited?.title||'')}"><label for="sbAnnouncementContent">เนื้อหา</label><textarea class="sb-input" id="sbAnnouncementContent" maxlength="12000" rows="5" required>${esc(edited?.content||'')}</textarea><label for="sbAnnouncementImage">URL ภาพประกอบ (ถ้ามี)</label><input class="sb-input" id="sbAnnouncementImage" type="url" value="${esc(edited?.image_url||'')}"><div class="sb-form-grid"><div><label for="sbAnnouncementStart">เริ่มแสดง</label><input class="sb-input" id="sbAnnouncementStart" type="datetime-local" required value="${toLocalInput(edited?.display_start)}"></div><div><label for="sbAnnouncementEnd">สิ้นสุดการแสดง</label><input class="sb-input" id="sbAnnouncementEnd" type="datetime-local" required value="${toLocalInput(edited?.display_end)}"></div><div><label for="sbRelatedStart">วันที่เกี่ยวข้อง</label><input class="sb-input" id="sbRelatedStart" type="date" value="${esc(edited?.related_start||'')}"></div><div><label for="sbRelatedEnd">ถึงวันที่</label><input class="sb-input" id="sbRelatedEnd" type="date" value="${esc(edited?.related_end||'')}"></div><div><label for="sbRelatedStartTime">เวลาเริ่มกิจกรรม</label><input class="sb-input" id="sbRelatedStartTime" type="time" value="${esc(String(edited?.related_start_time||'').slice(0,5))}"></div><div><label for="sbRelatedEndTime">เวลาสิ้นสุดกิจกรรม</label><input class="sb-input" id="sbRelatedEndTime" type="time" value="${esc(String(edited?.related_end_time||'').slice(0,5))}"></div></div><label for="sbAnnouncementFiles">ไฟล์แนบใหม่ (สูงสุด 3 ไฟล์, 2 MB รวม)</label><input class="sb-input" id="sbAnnouncementFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple><label><input id="sbAnnouncementPublished" type="checkbox" ${edited?.status==='published'?'checked':''}> เผยแพร่ให้พนักงานเห็น</label><div id="sbAnnouncementMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${edited?'บันทึกประกาศ':'สร้างประกาศ'}</button>${edited?'<button class="sb-button secondary" type="button" id="sbAnnouncementCancelEdit">ยกเลิกการแก้ไข</button>':''}</form></section><section class="sb-card"><h2>รายการประกาศ</h2>${announcements.map(item=>`<article class="sb-card" style="margin:12px 0"><b>${esc(item.title)}</b><p class="sb-subtle">${item.status==='published'?'เผยแพร่':'ฉบับร่าง'} · ${dateText(String(item.display_start).slice(0,10))} · รับทราบ ${announcementReads.filter(receipt=>receipt.announcement_id===item.id).length} ครั้ง</p><button class="sb-button secondary" data-announcement-edit="${esc(item.id)}">แก้ไข</button> <button class="sb-button danger" data-announcement-delete="${esc(item.id)}">ลบ</button></article>`).join('')||'<div class="sb-empty">ยังไม่มีประกาศ</div>'}</section></div>`;
    view.querySelector('#sbAnnouncementForm').addEventListener('submit',saveAnnouncement);
    view.querySelector('#sbAnnouncementCancelEdit')?.addEventListener('click',()=>{editingAnnouncementId='';renderAnnouncementsView(view);});
    view.querySelectorAll('[data-announcement-edit]').forEach(button=>button.addEventListener('click',()=>{editingAnnouncementId=button.dataset.announcementEdit;renderAnnouncementsView(view);}));
    view.querySelectorAll('[data-announcement-delete]').forEach(button=>button.addEventListener('click',()=>deleteAnnouncement(button.dataset.announcementDelete)));
  }

  function toLocalInput(value) { if(!value)return ''; const date=new Date(value); if(Number.isNaN(date.getTime()))return ''; const local=new Date(date.getTime()-date.getTimezoneOffset()*60000); return local.toISOString().slice(0,16); }
  function renderAnnouncementFiles(files=[]) { return (files||[]).map(file=>['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)&&String(file.data||'').startsWith(`data:${file.type};base64,`)?`<a class="sb-subtle" href="${esc(file.data)}" target="_blank" rel="noopener">เปิด ${esc(file.name||'ไฟล์แนบ')}</a><br>`:'').join(''); }

  async function saveAnnouncement(event) {
    event.preventDefault(); if(!roleIsHr(profile)||loading)return;
    const form=event.currentTarget,title=form.querySelector('#sbAnnouncementTitle').value.trim(),content=form.querySelector('#sbAnnouncementContent').value.trim(),start=form.querySelector('#sbAnnouncementStart').value,end=form.querySelector('#sbAnnouncementEnd').value,relatedStart=form.querySelector('#sbRelatedStart').value,relatedEnd=form.querySelector('#sbRelatedEnd').value,relatedStartTime=form.querySelector('#sbRelatedStartTime').value,relatedEndTime=form.querySelector('#sbRelatedEndTime').value;
    if(new Date(start)>=new Date(end)){showMessage('#sbAnnouncementMessage','เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม','error');return;}
    if(relatedStart&&relatedEnd&&relatedEnd<relatedStart){showMessage('#sbAnnouncementMessage','ช่วงวันที่เกี่ยวข้องไม่ถูกต้อง','error');return;}
    if(Boolean(relatedStartTime)!==Boolean(relatedEndTime)||(relatedStartTime&&relatedEndTime&&relatedEndTime<=relatedStartTime)){showMessage('#sbAnnouncementMessage','กรุณาระบุเวลาเริ่มและสิ้นสุดกิจกรรมให้ครบและถูกต้อง','error');return;}
    setLoading(true);
    try {
      const added=await readApprovalFiles(form.querySelector('#sbAnnouncementFiles').files),existing=announcements.find(item=>item.id===editingAnnouncementId),attachments=[...(existing?.attachments||[]),...added];
      if(attachments.length>3||attachments.reduce((n,file)=>n+Math.floor(String(file.data||'').length*.75),0)>2*1024*1024)throw new Error('ไฟล์แนบรวมต้องไม่เกิน 3 ไฟล์และ 2 MB');
      const row={company_id:profile.company_id,title,content,image_url:/^https?:\/\//i.test(form.querySelector('#sbAnnouncementImage').value.trim())?form.querySelector('#sbAnnouncementImage').value.trim():null,related_start:relatedStart||null,related_end:relatedEnd||null,related_start_time:relatedStartTime||null,related_end_time:relatedEndTime||null,display_start:new Date(start).toISOString(),display_end:new Date(end).toISOString(),status:form.querySelector('#sbAnnouncementPublished').checked?'published':'draft',attachments,updated_by:session.id};
      const result=existing?await client.from('announcements').update(row).eq('id',existing.id):await client.from('announcements').insert({...row,created_by:session.id});
      if(result.error)throw result.error;
      editingAnnouncementId='';await reloadData();renderAnnouncementsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',existing?'บันทึกประกาศแล้ว':'สร้างประกาศแล้ว','success');
    } catch(error){showMessage('#sbAnnouncementMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  async function deleteAnnouncement(id) {
    if(!roleIsHr(profile)||loading||!window.confirm('ลบประกาศนี้หรือไม่?'))return;
    setLoading(true);
    try{const {error}=await client.from('announcements').delete().eq('id',id);if(error)throw error;await reloadData();renderAnnouncementsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ลบประกาศแล้ว','success');}
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  function renderTeamView(view) {
    const today=bangkokDate();
    const edited=employees.find(person=>person.id===editingEmployeeId);
    view.innerHTML=`<div class="sb-grid">${employeeExtrasAvailable?`<section class="sb-card"><h2>${edited?'แก้ไขพนักงาน':'เพิ่มพนักงาน'}</h2><form id="sbEmployeeForm"><div class="sb-form-grid"><div><label for="sbEmployeeCode">รหัสพนักงาน</label><input class="sb-input" id="sbEmployeeCode" maxlength="40" required value="${esc(edited?.employee_code||'')}"></div><div><label for="sbEmployeeName">ชื่อ-นามสกุล</label><input class="sb-input" id="sbEmployeeName" maxlength="160" required value="${esc(edited?.full_name||'')}"></div><div><label for="sbEmployeeNickname">ชื่อเล่น</label><input class="sb-input" id="sbEmployeeNickname" maxlength="80" value="${esc(edited?.nickname||'')}"></div><div><label for="sbEmployeeAge">อายุ</label><input class="sb-input" id="sbEmployeeAge" type="number" min="18" max="80" value="${esc(edited?.age||'')}"></div><div><label for="sbEmployeeDepartment">แผนก</label><select class="sb-input" id="sbEmployeeDepartment"><option value="">ไม่ระบุ</option>${departments.map(department=>`<option value="${esc(department.id)}" ${edited?.department_id===department.id?'selected':''}>${esc(department.name)}</option>`).join('')}</select></div><div><label for="sbEmployeePosition">ตำแหน่ง</label><input class="sb-input" id="sbEmployeePosition" maxlength="120" value="${esc(edited?.position||'')}"></div><div><label for="sbEmployeeType">ประเภท</label><select class="sb-input" id="sbEmployeeType">${[['permanent','พนักงานประจำ'],['part_time','พาร์ทไทม์'],['intern','นักศึกษาฝึกงาน'],['contractor','สัญญาจ้าง']].map(([value,label])=>`<option value="${value}" ${edited?.employee_type===value?'selected':''}>${label}</option>`).join('')}</select></div><div><label for="sbEmployeeStart">วันเริ่มงาน</label><input class="sb-input" id="sbEmployeeStart" type="date" value="${esc(edited?.start_date||'')}"></div><div><label for="sbEmployeeSalary">เงินเดือนพื้นฐาน (บาท)</label><input class="sb-input" id="sbEmployeeSalary" type="number" min="0" step="0.01" value="${esc(edited?.monthly_salary??'')}"></div><div><label for="sbEmployeeStatus">สถานะ</label><select class="sb-input" id="sbEmployeeStatus"><option value="active" ${edited?.status==='active'?'selected':''}>ปฏิบัติงาน</option><option value="inactive" ${edited?.status==='inactive'?'selected':''}>ไม่ปฏิบัติงาน</option></select></div><div><label for="sbEmployeeWorkMode">รูปแบบงาน</label><input class="sb-input" id="sbEmployeeWorkMode" value="${esc(edited?.work_mode||'สำนักงาน')}"></div><div><label for="sbEmployeeShiftName">ชื่อกะอ้างอิง</label><input class="sb-input" id="sbEmployeeShiftName" value="${esc(edited?.shift_name||'')}"></div><div><label for="sbEmployeeWorkStart">เริ่มงานมาตรฐาน</label><input class="sb-input" id="sbEmployeeWorkStart" type="time" value="${esc(String(edited?.work_start||'').slice(0,5))}"></div><div><label for="sbEmployeeWorkEnd">เลิกงานมาตรฐาน</label><input class="sb-input" id="sbEmployeeWorkEnd" type="time" value="${esc(String(edited?.work_end||'').slice(0,5))}"></div></div><div id="sbEmployeeMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${edited?'บันทึกการแก้ไข':'เพิ่มพนักงาน'}</button>${edited?'<button class="sb-button secondary" type="button" id="sbEmployeeCancelEdit">ยกเลิก</button>':''}</form></section>`:'<section class="sb-card"><h2>จัดการพนักงาน</h2><div class="sb-status error">การเพิ่ม/แก้ไขพนักงานต้อง apply migration 202611140002_worktime_modules.sql ก่อน</div></section>'}<section class="sb-card ${employeeExtrasAvailable?'sb-wide':''}"><h2>รายชื่อพนักงาน</h2><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>รหัส</th><th>ชื่อ</th><th>แผนก</th><th>ตำแหน่ง</th><th>เงินเดือน</th><th>สถานะ</th><th>ลงเวลาวันนี้</th>${employeeExtrasAvailable?'<th>แก้ไข</th>':''}</tr></thead><tbody>${employees.map(person=>{const row=attendance.find(a=>a.employee_id===person.id&&a.work_date===today);return `<tr><td>${esc(person.employee_code)}</td><td>${esc(person.full_name)}</td><td>${esc(person.department_name||'—')}</td><td>${esc(person.position||'—')}</td><td>${person.monthly_salary==null?'—':currency(person.monthly_salary)}</td><td>${esc(person.status)}</td><td>${row?`${timeText(row.clock_in_at)}${row.clock_out_at?` – ${timeText(row.clock_out_at)}`:' · ยังไม่ออก'}`:'—'}</td>${employeeExtrasAvailable?`<td><button class="sb-button secondary" data-employee-edit="${esc(person.id)}">แก้ไข</button></td>`:''}</tr>`}).join('')||`<tr><td colspan="${employeeExtrasAvailable?8:7}" class="sb-empty">ยังไม่มีพนักงานในฐานข้อมูล</td></tr>`}</tbody></table></div><p class="sb-footer-note">การสร้างผู้ใช้ Auth และผูกบัญชีเข้ากับพนักงานยังต้องทำโดยผู้ดูแล Supabase</p></section></div>`;
    view.querySelector('#sbEmployeeForm')?.addEventListener('submit',saveEmployee);
    view.querySelector('#sbEmployeeCancelEdit')?.addEventListener('click',()=>{editingEmployeeId='';renderTeamView(view);});
    view.querySelectorAll('[data-employee-edit]').forEach(button=>button.addEventListener('click',()=>{editingEmployeeId=button.dataset.employeeEdit;renderTeamView(view);}));
  }

  async function saveEmployee(event) {
    event.preventDefault();if(!roleIsHr(profile)||loading)return;
    const form=event.currentTarget,personId=editingEmployeeId||null,salaryText=form.querySelector('#sbEmployeeSalary').value;
    const args={p_employee_id:personId,p_department_id:form.querySelector('#sbEmployeeDepartment').value||null,p_employee_code:form.querySelector('#sbEmployeeCode').value.trim(),p_full_name:form.querySelector('#sbEmployeeName').value.trim(),p_nickname:form.querySelector('#sbEmployeeNickname').value.trim()||null,p_age:form.querySelector('#sbEmployeeAge').value?Number(form.querySelector('#sbEmployeeAge').value):null,p_position:form.querySelector('#sbEmployeePosition').value.trim()||null,p_employee_type:form.querySelector('#sbEmployeeType').value,p_start_date:form.querySelector('#sbEmployeeStart').value||null,p_status:form.querySelector('#sbEmployeeStatus').value,p_monthly_salary:salaryText===''?null:Number(salaryText),p_work_start:form.querySelector('#sbEmployeeWorkStart').value||null,p_work_end:form.querySelector('#sbEmployeeWorkEnd').value||null,p_shift_name:form.querySelector('#sbEmployeeShiftName').value.trim()||null,p_work_mode:form.querySelector('#sbEmployeeWorkMode').value.trim()||'สำนักงาน'};
    setLoading(true);try{const {error}=await client.rpc('hr_save_employee',args);if(error)throw error;editingEmployeeId='' ;await reloadData();renderTeamView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',personId?'บันทึกข้อมูลพนักงานแล้ว':'เพิ่มพนักงานแล้ว','success');}
    catch(error){showMessage('#sbEmployeeMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderHistoryView(view) {
    const start=view.querySelector('#sbHistoryStart')?.value||'',end=view.querySelector('#sbHistoryEnd')?.value||'',rows=attendance.filter(row=>(!start||row.work_date>=start)&&(!end||row.work_date<=end)).sort((a,b)=>b.work_date.localeCompare(a.work_date)||b.clock_in_at.localeCompare(a.clock_in_at));
    view.innerHTML=`<section class="sb-card"><h2>${roleIsHr(profile)?'ประวัติลงเวลาพนักงาน':'ประวัติลงเวลาของฉัน'}</h2><div class="sb-form-grid"><div><label for="sbHistoryStart">ตั้งแต่</label><input class="sb-input" id="sbHistoryStart" type="date" value="${esc(start)}"></div><div><label for="sbHistoryEnd">ถึง</label><input class="sb-input" id="sbHistoryEnd" type="date" value="${esc(end)}"></div></div>${renderAttendanceTable(rows,employees)}</section>`;
    view.querySelectorAll('#sbHistoryStart,#sbHistoryEnd').forEach(input=>input.addEventListener('change',()=>renderHistoryView(view)));
  }

  function renderCalendarView(view) {
    const hr=roleIsHr(profile),rows=(hr?leaves:teamLeaveCalendar).slice(),today=bangkokDate(),selected=view.querySelector('#sbCalendarMonth')?.value||today.slice(0,7),[year,month]=selected.split('-').map(Number),first=new Date(year,month-1,1),days=new Date(year,month,0).getDate(),offset=first.getDay(),monthRows=rows.filter(row=>String(row.start_date).slice(0,7)<=selected&&String(row.end_date).slice(0,7)>=selected);
    const cells=Array.from({length:offset},()=>'<div class="sb-calendar-cell is-empty" aria-hidden="true"></div>');
    for(let day=1;day<=days;day++){
      const iso=`${selected}-${String(day).padStart(2,'0')}`,items=monthRows.filter(row=>row.start_date<=iso&&row.end_date>=iso);
      cells.push(`<div class="sb-calendar-cell${iso===today?' is-today':''}"><b class="sb-calendar-day">${day}</b>${items.map(row=>`<div class="sb-calendar-leave ${esc(row.status)}" title="${esc(row.employee_name||employees.find(person=>person.id===row.employee_id)?.full_name||'พนักงาน')} · ${esc(row.leave_type)} · ${esc(statusTh(row.status))}"><span>${esc(row.employee_name||employees.find(person=>person.id===row.employee_id)?.full_name||'พนักงาน')}</span><small>${esc(row.leave_type)} · ${esc(statusTh(row.status))}</small></div>`).join('')}</div>`);
    }
    while(cells.length%7)cells.push('<div class="sb-calendar-cell is-empty" aria-hidden="true"></div>');
    view.innerHTML=`<section class="sb-card"><div class="sb-calendar-heading"><div><h2>${hr?'ตารางวันลาของบริษัท':'ตารางวันลาของแผนก'}</h2><p class="sb-subtle">${hr?'แสดงคำขอลาของบริษัท':'แสดงเฉพาะชื่อ ประเภท และสถานะของแผนก โดยไม่เปิดเผยเหตุผลส่วนตัว'} · ข้อมูลจาก Supabase</p></div><label for="sbCalendarMonth">เลือกเดือน<input class="sb-input" id="sbCalendarMonth" type="month" value="${esc(selected)}"></label></div><div class="sb-calendar-scroll"><div class="sb-calendar-grid"><div class="sb-calendar-weekday">อา.</div><div class="sb-calendar-weekday">จ.</div><div class="sb-calendar-weekday">อ.</div><div class="sb-calendar-weekday">พ.</div><div class="sb-calendar-weekday">พฤ.</div><div class="sb-calendar-weekday">ศ.</div><div class="sb-calendar-weekday">ส.</div>${cells.join('')}</div></div><p class="sb-footer-note">สีเหลือง: รออนุมัติ · สีเขียว: อนุมัติ · สีแดง: ไม่อนุมัติ</p></section><section class="sb-card"><h2>รายการวันลาในเดือนนี้</h2>${hr?renderLeaveTable(monthRows,employees,true):`<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ช่วงวัน</th><th>สถานะ</th></tr></thead><tbody>${monthRows.map(row=>`<tr><td>${esc(row.employee_name)}</td><td>${esc(row.leave_type)}</td><td>${dateText(row.start_date)} – ${dateText(row.end_date)}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span></td></tr>`).join('')||'<tr><td colspan="4" class="sb-empty">ยังไม่มีรายการวันลาในเดือนนี้</td></tr>'}</tbody></table></div>`}</section>`;
    view.querySelector('#sbCalendarMonth').addEventListener('change',()=>renderCalendarView(view));bindLeaveDecisions(view);
  }

  function renderPayrollView(view) {
    if(!payrollAvailable){view.innerHTML='<section class="sb-card"><h2>สลิปเงินเดือน</h2><div class="sb-status error">ตารางเงินเดือนยังไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const hr=roleIsHr(profile),names=new Map(employees.map(person=>[person.id,person]));
    view.innerHTML=`<div class="sb-grid">${hr?`<section class="sb-card"><h2>ออกสลิปเงินเดือน</h2><form id="sbPayrollForm"><label for="sbPayrollEmployee">พนักงาน</label><select class="sb-input" id="sbPayrollEmployee" required>${employees.filter(person=>person.status==='active').map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select><label for="sbPayrollPeriod">รอบเดือน</label><input class="sb-input" id="sbPayrollPeriod" type="month" value="${bangkokDate().slice(0,7)}" required><div id="sbPayrollPreview" class="sb-status"></div><button class="sb-button" type="submit">ออกและบันทึกสลิป</button></form></section>`:''}<section class="sb-card ${hr?'sb-wide':''}"><div class="sb-card-heading"><h2>${hr?'สลิปที่ออกแล้ว':'สลิปของฉัน'}</h2><div class="sb-action-row"><button class="sb-button secondary" type="button" id="sbPayrollExport">ส่งออก CSV</button><button class="sb-button secondary" type="button" id="sbPayrollPrint">พิมพ์</button></div></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>รอบเดือน</th><th>พนักงาน</th><th>เงินเดือนพื้นฐาน</th><th>รายได้พิเศษ</th><th>รวม</th><th>ออกเมื่อ</th></tr></thead><tbody>${payrollRecords.map(row=>`<tr><td>${esc(String(row.pay_period).slice(0,7))} · ฉบับ ${row.version}</td><td>${esc(names.get(row.employee_id)?.full_name||'ฉัน')}</td><td>${currency(row.base_salary)}</td><td>${currency((row.special_earnings||[]).reduce((sum,item)=>sum+Number(item.amount||0),0))}</td><td><b>${currency(row.gross_income)}</b></td><td>${dateText(String(row.created_at).slice(0,10))}</td></tr>`).join('')||'<tr><td colspan="6" class="sb-empty">ยังไม่มีสลิป</td></tr>'}</tbody></table></div></section></div>`;
    view.querySelector('#sbPayrollExport')?.addEventListener('click',()=>exportPayrollCsv(payrollRecords,names));view.querySelector('#sbPayrollPrint')?.addEventListener('click',()=>window.print());
    if(hr){const form=view.querySelector('#sbPayrollForm');const refresh=()=>renderPayrollPreview(view);form.querySelector('#sbPayrollEmployee').addEventListener('change',refresh);form.querySelector('#sbPayrollPeriod').addEventListener('change',refresh);form.addEventListener('submit',issuePayrollRecord);refresh();}
  }

  function exportPayrollCsv(rows,names) {
    const csv=[['รอบเดือน','ฉบับ','รหัสพนักงาน','ชื่อพนักงาน','เงินเดือนพื้นฐาน','รายได้พิเศษ','รวมรายได้','วันที่ออก'],...rows.map(row=>[String(row.pay_period).slice(0,7),row.version,employees.find(person=>person.id===row.employee_id)?.employee_code||'',names.get(row.employee_id)?.full_name||'ฉัน',row.base_salary,(row.special_earnings||[]).reduce((sum,item)=>sum+Number(item.amount||0),0),row.gross_income,String(row.created_at).slice(0,10)])].map(line=>line.map(value=>`"${String(value??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`worktime-payroll-${bangkokDate()}.csv`;link.click();URL.revokeObjectURL(url);
  }

  function currency(value) { return new Intl.NumberFormat('th-TH',{style:'currency',currency:'THB',maximumFractionDigits:2}).format(Number(value)||0); }

  function payrollBreakdown(employeeId,period) {
    const base=Number(compensation.find(row=>row.employee_id===employeeId)?.monthly_salary);
    const special=approvalRequests.filter(row=>row.employee_id===employeeId&&row.request_type==='special_earning'&&row.status==='approved'&&String(row.fields?.date||'').slice(0,7)===period).map(row=>({request_id:row.id,type:row.fields?.earningType||'เงินได้พิเศษ',date:row.fields?.date||'',amount:Number(row.fields?.calculatedAmount)||Number(row.fields?.earningBase)*Number(row.fields?.earningRate)/100}));
    return {base:Number.isFinite(base)?base:null,special,gross:base+special.reduce((sum,item)=>sum+item.amount,0)};
  }

  function renderPayrollPreview(view) {
    const employeeId=view.querySelector('#sbPayrollEmployee')?.value,period=view.querySelector('#sbPayrollPeriod')?.value,preview=view.querySelector('#sbPayrollPreview');
    if(!preview)return;
    if(!employeeId||!period){preview.textContent='เลือกพนักงานและรอบเดือน';return;}
    const sums=payrollBreakdown(employeeId,period);
    preview.textContent=sums.base===null?'ยังไม่มีเงินเดือนพื้นฐานในข้อมูล HR':`เงินเดือนพื้นฐาน ${currency(sums.base)} · รายได้พิเศษ ${currency(sums.special.reduce((sum,item)=>sum+item.amount,0))} · รวม ${currency(sums.gross)}`;
  }

  async function issuePayrollRecord(event) {
    event.preventDefault();if(!roleIsHr(profile)||loading)return;
    const form=event.currentTarget,employeeId=form.querySelector('#sbPayrollEmployee').value,period=form.querySelector('#sbPayrollPeriod').value,sums=payrollBreakdown(employeeId,period);
    if(sums.base===null){showMessage('#sbGlobalMessage','กรุณาบันทึกเงินเดือนพื้นฐานของพนักงานก่อนออกสลิป','error');return;}
    const version=1+payrollRecords.filter(row=>row.employee_id===employeeId&&String(row.pay_period).slice(0,7)===period).reduce((max,row)=>Math.max(max,row.version),0);
    setLoading(true);
    try{const {error}=await client.from('payroll_records').insert({company_id:profile.company_id,employee_id:employeeId,pay_period:`${period}-01`,version,base_salary:sums.base,special_earnings:sums.special,gross_income:sums.gross,prepared_by:session.id});if(error)throw error;await reloadData();renderPayrollView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ออกสลิปและบันทึกแล้ว','success');}
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  function renderShiftsView(view) {
    const names=new Map(employees.map(person=>[person.id,person])),shiftNames=new Map(shifts.map(shift=>[shift.id,shift.name])),activeEmployees=employees.filter(person=>person.status==='active'),today=bangkokDate(),month=view.querySelector('#sbAssignmentMonth')?.value||today.slice(0,7),monthStart=`${month}-01`,monthEnd=`${month}-${String(new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate()).padStart(2,'0')}`;
    if(activeShiftDepartmentId&&!departments.some(department=>department.id===activeShiftDepartmentId))activeShiftDepartmentId='';
    const visibleEmployees=activeEmployees.filter(person=>!activeShiftDepartmentId||person.department_id===activeShiftDepartmentId),departmentCards=departments.map(department=>`<button type="button" class="sb-department-card ${activeShiftDepartmentId===department.id?'active':''}" data-shift-department="${esc(department.id)}"><b>${esc(department.name)}</b><span>${activeEmployees.filter(person=>person.department_id===department.id).length} คน</span><small>ดูรายชื่อและกะ →</small></button>`).join('');
    const latestByEmployee=new Map();shiftAssignments.filter(row=>row.effective_from<=monthEnd&&(!row.effective_to||row.effective_to>=monthStart)).slice().sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from))).forEach(row=>{if(!latestByEmployee.has(row.employee_id))latestByEmployee.set(row.employee_id,row);});
    const roster=visibleEmployees.map(person=>{const assignment=latestByEmployee.get(person.id),shift=assignment&&shifts.find(item=>item.id===assignment.shift_id);return `<tr><td>${esc(person.employee_code)} · ${esc(person.full_name)}</td><td>${esc(person.position||'—')}</td><td>${shift?`${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))} · ${dateText(assignment.effective_from)} – ${dateText(assignment.effective_to)}`:'ยังไม่กำหนดกะในเดือนนี้'}</td><td>${assignment?`<button type="button" class="sb-button secondary" data-shift-edit="${esc(person.id)}">แก้ไขกะ</button>`:'—'}</td></tr>`;}).join('');
    view.innerHTML=`<section class="sb-card sb-shift-departments"><div class="sb-card-heading"><div><h2>เลือกแผนก</h2><p>เลือกแผนกเพื่อดูรายชื่อพนักงานและกะทำงาน</p></div><button type="button" class="sb-button secondary" data-shift-department="">ทุกแผนก</button></div><div class="sb-department-grid">${departmentCards||'<p class="sb-empty">ยังไม่มีแผนกในระบบ</p>'}</div></section><section class="sb-card sb-wide"><div class="sb-card-heading"><div><h2>${esc(departments.find(item=>item.id===activeShiftDepartmentId)?.name||'พนักงานทุกแผนก')}</h2><p>ตารางกะประจำเดือน ${esc(month)}</p></div><label class="sb-date-filter" for="sbAssignmentMonth">เดือนที่แสดง<input class="sb-input" id="sbAssignmentMonth" type="month" value="${esc(month)}"></label></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ตำแหน่ง</th><th>กะทำงาน</th><th></th></tr></thead><tbody>${roster||`<tr><td colspan="4" class="sb-empty">${activeEmployees.length?'ไม่พบพนักงานในแผนกนี้':'ยังไม่มีพนักงานที่ปฏิบัติงาน'}</td></tr>`}</tbody></table></div></section><div class="sb-grid"><section class="sb-card"><h2>เพิ่มกะทำงาน</h2><p>สร้างกะสำเร็จรูปที่เลือกใช้กับพนักงานได้</p><form id="sbShiftForm"><label for="sbShiftName">ชื่อกะ</label><input class="sb-input" id="sbShiftName" maxlength="80" required placeholder="เช่น กะเช้า / กะพิเศษ"><div class="sb-form-grid"><div><label for="sbShiftStart">เริ่มงาน</label><input class="sb-input" id="sbShiftStart" type="time" required value="09:00"></div><div><label for="sbShiftEnd">เลิกงาน</label><input class="sb-input" id="sbShiftEnd" type="time" required value="18:00"></div><div><label for="sbShiftGrace">ผ่อนผัน (นาที)</label><input class="sb-input" id="sbShiftGrace" type="number" min="0" max="240" value="0"></div></div><button class="sb-button" type="submit">บันทึกกะ</button></form></section><section class="sb-card"><h2>กำหนดกะให้พนักงาน</h2><form id="sbAssignmentForm"><input type="hidden" id="sbAssignmentId"><label for="sbAssignmentDepartment">แผนก</label><select class="sb-input" id="sbAssignmentDepartment"><option value="">ทุกแผนก</option>${departments.map(item=>`<option value="${esc(item.id)}" ${item.id===activeShiftDepartmentId?'selected':''}>${esc(item.name)}</option>`).join('')}</select><label for="sbAssignmentEmployee">พนักงาน</label><select class="sb-input" id="sbAssignmentEmployee" required>${visibleEmployees.map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select><label for="sbAssignmentShift">กะ</label><select class="sb-input" id="sbAssignmentShift" required>${shifts.filter(shift=>shift.active).map(shift=>`<option value="${esc(shift.id)}">${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))}</option>`).join('')}</select><div class="sb-form-grid"><div><label for="sbAssignmentFrom">เริ่มมีผล</label><input class="sb-input" id="sbAssignmentFrom" type="date" required value="${monthStart}"></div><div><label for="sbAssignmentTo">สิ้นสุด</label><input class="sb-input" id="sbAssignmentTo" type="date" value="${monthEnd}"></div></div><button class="sb-button" type="submit">กำหนดกะ</button></form></section></div><section class="sb-card sb-wide"><h2>รายการกะ</h2>${shifts.map(shift=>`<p>${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))} · ${shift.active?'ใช้งาน':'ปิดใช้งาน'} ${shift.active?`<button class="sb-button danger" data-shift-disable="${esc(shift.id)}">ปิดกะ</button>`:''}</p>`).join('')||'<p class="sb-empty">ยังไม่มีกะ · เพิ่มกะใหม่ได้จากแบบฟอร์มด้านบน</p>'}</section>`;
    view.querySelectorAll('[data-shift-department]').forEach(button=>button.addEventListener('click',()=>{activeShiftDepartmentId=button.dataset.shiftDepartment||'';renderShiftsView(view);}));
    view.querySelector('#sbAssignmentMonth').addEventListener('change',event=>{const value=event.currentTarget.value;if(!/^\d{4}-\d{2}$/.test(value))return;const end=`${value}-${String(new Date(Number(value.slice(0,4)),Number(value.slice(5,7)),0).getDate()).padStart(2,'0')}`;view.querySelector('#sbAssignmentFrom').value=`${value}-01`;view.querySelector('#sbAssignmentTo').value=end;renderShiftsView(view);});
    view.querySelector('#sbAssignmentDepartment').addEventListener('change',event=>{activeShiftDepartmentId=event.currentTarget.value;renderShiftsView(view);});
    view.querySelector('#sbShiftForm').addEventListener('submit',createShift);view.querySelector('#sbAssignmentForm').addEventListener('submit',assignShift);
    view.querySelectorAll('[data-shift-edit]').forEach(button=>button.addEventListener('click',()=>{const personId=button.dataset.shiftEdit,assignment=latestByEmployee.get(personId),form=view.querySelector('#sbAssignmentForm');if(!assignment)return;form.querySelector('#sbAssignmentId').value=assignment.id;form.querySelector('#sbAssignmentEmployee').value=personId;form.querySelector('#sbAssignmentShift').value=assignment.shift_id;form.querySelector('#sbAssignmentFrom').value=assignment.effective_from;form.querySelector('#sbAssignmentTo').value=assignment.effective_to||'';form.querySelector('button[type="submit"]').textContent='บันทึกการแก้ไข';form.scrollIntoView({behavior:'smooth',block:'center'});}));
    view.querySelectorAll('[data-shift-disable]').forEach(button=>button.addEventListener('click',()=>disableShift(button.dataset.shiftDisable)));
  }

  async function createShift(event) {
    event.preventDefault();const form=event.currentTarget,name=form.querySelector('#sbShiftName').value.trim(),start=form.querySelector('#sbShiftStart').value,end=form.querySelector('#sbShiftEnd').value,grace=Number(form.querySelector('#sbShiftGrace').value)||0;
    if(end===start){showMessage('#sbGlobalMessage','เวลาเริ่มและเลิกงานต้องไม่เป็นเวลาเดียวกัน','error');return;}
    setLoading(true);try{const {error}=await client.from('shifts').insert({company_id:profile.company_id,name,work_start:start,work_end:end,late_grace_minutes:grace});if(error)throw error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกกะแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  async function assignShift(event) {
    event.preventDefault();const form=event.currentTarget,assignmentId=form.querySelector('#sbAssignmentId').value,employeeId=form.querySelector('#sbAssignmentEmployee').value,shiftId=form.querySelector('#sbAssignmentShift').value,start=form.querySelector('#sbAssignmentFrom').value,end=form.querySelector('#sbAssignmentTo').value||null;
    if(end&&end<start){showMessage('#sbGlobalMessage','วันที่สิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม','error');return;}
    const overlaps=shiftAssignments.some(row=>row.id!==assignmentId&&row.employee_id===employeeId&&row.effective_from<=(end||'9999-12-31')&&(row.effective_to||'9999-12-31')>=start);
    if(overlaps){showMessage('#sbGlobalMessage','ช่วงวันที่นี้ทับซ้อนกับกะที่กำหนดไว้แล้ว','error');return;}
    setLoading(true);try{const values={company_id:profile.company_id,employee_id:employeeId,shift_id:shiftId,effective_from:start,effective_to:end};const result=assignmentId?await client.from('employee_shifts').update(values).eq('id',assignmentId):await client.from('employee_shifts').insert(values);if(result.error)throw result.error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',assignmentId?'แก้ไขกะของพนักงานแล้ว':'กำหนดกะให้พนักงานแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  async function disableShift(id) {
    if(!window.confirm('ปิดกะนี้หรือไม่?'))return;setLoading(true);try{const {error}=await client.from('shifts').update({active:false}).eq('id',id);if(error)throw error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ปิดกะแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderSettingsView(view) {
    if(!settingsAvailable){view.innerHTML='<section class="sb-card"><h2>ตั้งค่าระบบ</h2><div class="sb-status error">ตารางตั้งค่าบริษัทไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const settings=companySettings?.settings||{},workDays=Array.isArray(settings.work_days)?settings.work_days:[1,2,3,4,5],minimum=settings.minimum_coverage&&typeof settings.minimum_coverage==='object'?settings.minimum_coverage:{};
    view.innerHTML=`<section class="sb-card"><h2>ตั้งค่าการทำงาน</h2><form id="sbSettingsForm"><div class="sb-form-grid"><div><label for="sbWorkStart">เวลาเริ่มมาตรฐาน</label><input class="sb-input" id="sbWorkStart" type="time" value="${esc(settings.workStart||'09:00')}" required></div><div><label for="sbWorkEnd">เวลาเลิกมาตรฐาน</label><input class="sb-input" id="sbWorkEnd" type="time" value="${esc(settings.workEnd||'18:00')}" required></div><div><label for="sbLateGrace">ผ่อนผัน (นาที)</label><input class="sb-input" id="sbLateGrace" type="number" min="0" max="240" value="${Number(settings.lateGrace)||0}"></div><div><label for="sbLeaveQuota">โควตาพักร้อน (วัน)</label><input class="sb-input" id="sbLeaveQuota" type="number" min="0" max="365" step="0.5" value="${companySettings?.annual_leave_quota??6}"></div></div><section class="sb-settings-section"><h3>วันทำงานของบริษัท</h3><p class="sb-subtle">ใช้ประกอบการตรวจจำนวนคนคงเหลือในแผนกขณะยื่นลา (ค่าเริ่มต้น จันทร์–ศุกร์)</p><div class="sb-weekday-list">${[['1','จ.'],['2','อ.'],['3','พ.'],['4','พฤ.'],['5','ศ.'],['6','ส.'],['7','อา.']].map(([value,label])=>`<label><input type="checkbox" name="sbWorkDay" value="${value}" ${workDays.map(Number).includes(Number(value))?'checked':''}> ${label}</label>`).join('')}</div></section><section class="sb-settings-section"><h3>จำนวนพนักงานขั้นต่ำที่ต้องเหลือ</h3><div class="sb-form-grid">${departments.map(department=>{const count=Math.max(1,employees.filter(person=>person.status==='active'&&person.department_id===department.id).length),selected=Math.min(count,Math.max(1,Number(minimum[department.id])||1));return `<div><label for="sbCoverage_${esc(department.id)}">${esc(department.name)}</label><input class="sb-input" id="sbCoverage_${esc(department.id)}" type="number" min="1" max="${count}" value="${selected}" data-coverage-department="${esc(department.id)}"></div>`;}).join('')||'<p class="sb-empty">เพิ่มแผนกก่อนกำหนดกำลังคนขั้นต่ำ</p>'}</div></section><div id="sbSettingsMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">บันทึกการตั้งค่า</button></form></section>`;
    view.querySelector('#sbSettingsForm').addEventListener('submit',saveSettings);
  }

  async function saveSettings(event) {
    event.preventDefault();const form=event.currentTarget,start=form.querySelector('#sbWorkStart').value,end=form.querySelector('#sbWorkEnd').value,quota=Number(form.querySelector('#sbLeaveQuota').value),grace=Number(form.querySelector('#sbLateGrace').value),work_days=[...form.querySelectorAll('[name="sbWorkDay"]:checked')].map(input=>Number(input.value)),minimum_coverage={};form.querySelectorAll('[data-coverage-department]').forEach(input=>minimum_coverage[input.dataset.coverageDepartment]=Number(input.value));
    if(end<=start||quota<0||quota>365||grace<0||grace>240||!work_days.length||Object.values(minimum_coverage).some(value=>!Number.isInteger(value)||value<1)){showMessage('#sbSettingsMessage','กรุณาตรวจสอบเวลา โควตา วันทำงาน และจำนวนคนขั้นต่ำ','error');return;}
    setLoading(true);try{const {error}=await client.from('company_settings').upsert({company_id:profile.company_id,settings:{...(companySettings?.settings||{}),workStart:start,workEnd:end,lateGrace:grace,work_days,minimum_coverage},annual_leave_quota:quota},{onConflict:'company_id'});if(error)throw error;await reloadData();renderSettingsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกการตั้งค่าแล้ว','success');}catch(error){showMessage('#sbSettingsMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderReportsView(view) {
    const today=bangkokDate(),start=view.querySelector('#sbReportStart')?.value||today,end=view.querySelector('#sbReportEnd')?.value||today,rows=attendance.filter(row=>row.work_date>=start&&row.work_date<=end).sort((a,b)=>b.work_date.localeCompare(a.work_date)||b.clock_in_at.localeCompare(a.clock_in_at)),present=new Set(rows.map(row=>row.employee_id)).size,open=rows.filter(row=>!row.clock_out_at).length;
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>รายงานลงเวลา</h2><div class="sb-form-grid"><div><label for="sbReportStart">ตั้งแต่</label><input class="sb-input" id="sbReportStart" type="date" value="${esc(start)}"></div><div><label for="sbReportEnd">ถึง</label><input class="sb-input" id="sbReportEnd" type="date" value="${esc(end)}"></div></div><div class="sb-stat-row"><div class="sb-stat"><b>${employees.filter(person=>person.status==='active').length}</b><span>พนักงาน active</span></div><div class="sb-stat"><b>${present}</b><span>พนักงานที่มีรายการ</span></div><div class="sb-stat"><b>${open}</b><span>ยังไม่ลงเวลาออก</span></div></div></section><section class="sb-card"><h2>คำขอรอพิจารณา</h2><div class="sb-stat-row"><div class="sb-stat"><b>${leaves.filter(row=>row.status==='pending').length}</b><span>คำขอลา</span></div><div class="sb-stat"><b>${approvalRequests.filter(row=>row.status==='pending').length}</b><span>คำขอทั่วไป</span></div></div></section><section class="sb-card sb-wide"><div class="sb-card-heading"><h2>ลงเวลารายบุคคล</h2><button class="sb-button secondary" id="sbExportAttendance">ส่งออก CSV</button></div>${renderAttendanceTable(rows,employees)}</section></div>`;
    view.querySelectorAll('#sbReportStart,#sbReportEnd').forEach(input=>input.addEventListener('change',()=>renderReportsView(view)));
    view.querySelector('#sbExportAttendance').addEventListener('click',()=>exportAttendanceCsv(rows));
  }
  function exportAttendanceCsv(rows) {
    const names=new Map(employees.map(person=>[person.id,person.full_name]));
    const csv=[['วันที่','รหัสพนักงาน','ชื่อพนักงาน','เวลาเข้า','เวลาออก'],...rows.map(row=>[row.work_date,employees.find(person=>person.id===row.employee_id)?.employee_code||'',names.get(row.employee_id)||'',row.clock_in_at||'',row.clock_out_at||''])].map(line=>line.map(value=>`"${String(value??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`worktime-attendance-${bangkokDate()}.csv`;link.click();URL.revokeObjectURL(url);
  }

  function renderAttendanceTable(rows, people) {
    const names=new Map(people.map(person=>[person.id,person]));
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>พนักงาน</th><th>เข้า</th><th>ออก</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${dateText(row.work_date)}</td><td>${esc(names.get(row.employee_id)?.full_name||'พนักงาน')}</td><td>${timeText(row.clock_in_at)}</td><td>${timeText(row.clock_out_at)}</td></tr>`).join('')||'<tr><td colspan="4" class="sb-empty">ยังไม่มีรายการลงเวลา</td></tr>'}</tbody></table></div>`;
  }

  function renderLeaveTable(rows, people, canReview) {
    const names=new Map(people.map(person=>[person.id,person]));
    const canCancel=!canReview&&!roleIsHr(profile),showActions=canReview||canCancel;
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ช่วงวัน / เหตุผล</th><th>สถานะ</th>${showActions?'<th>ดำเนินการ</th>':''}</tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(names.get(row.employee_id)?.full_name||'ฉัน')}</td><td>${esc(row.leave_type)}${row.duration_part&&row.duration_part!=='full'?`<small class="sb-subtle"><br>${row.duration_part==='morning'?'ครึ่งวันเช้า':'ครึ่งวันบ่าย'}</small>`:''}</td><td>${dateText(row.start_date)} – ${dateText(row.end_date)}${row.reason?`<details class="sb-request-details"><summary>ดูเหตุผลก่อนพิจารณา</summary><p>${esc(row.reason)}</p></details>`:`<small class="sb-subtle"><br>ไม่ได้ระบุเหตุผล</small>`}${row.attachments?.length?`<details class="sb-request-details"><summary>ไฟล์แนบ ${row.attachments.length} ไฟล์</summary>${renderAnnouncementFiles(row.attachments)}</details>`:''}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span>${row.decision_note?`<small class="sb-subtle"><br>${esc(row.decision_note)}</small>`:''}</td>${showActions?`<td>${canReview&&row.status==='pending'?`<button class="sb-button" data-leave-approve="${esc(row.id)}">อนุมัติ</button> <button class="sb-button danger" data-leave-reject="${esc(row.id)}">ไม่อนุมัติ</button>`:canCancel&&row.status==='pending'?`<button class="sb-button danger" data-leave-cancel="${esc(row.id)}">ยกเลิก</button>`:'—'}</td>`:''}</tr>`).join('')||`<tr><td colspan="${showActions?5:4}" class="sb-empty">ยังไม่มีคำขอลา</td></tr>`}</tbody></table></div>`;
  }

  async function punch(action) {
    if(loading)return; setLoading(true);
    try { const {error}=await client.rpc('employee_clock',{action}); if(error)throw error; await reloadData(); shell(); showMessage('#sbGlobalMessage',action==='clock_in'?'ลงเวลาเข้าเรียบร้อย':'ลงเวลาออกเรียบร้อย','success'); }
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');} finally{setLoading(false);}
  }

  async function submitLeave(event) {
    event.preventDefault(); const form=event.currentTarget, start=form.querySelector('#sbLeaveStart').value,end=form.querySelector('#sbLeaveEnd').value,durationPart=leaveExtrasAvailable?form.querySelector('#sbLeaveDuration').value:'full';
    if(!employee?.id){showMessage('#sbLeaveMessage','ไม่พบข้อมูลพนักงานที่เชื่อมกับบัญชี','error');return;}
    if(end<start||(durationPart!=='full'&&start!==end)){showMessage('#sbLeaveMessage','ตรวจสอบช่วงวันที่ลา · การลาครึ่งวันต้องเลือกวันเดียวกัน','error');return;}
    setLoading(true);
    try {
      const files=form.querySelector('#sbLeaveFiles')?.files||[];if(leaveExtrasAvailable&&files.length>3)throw new Error('แนบไฟล์ได้สูงสุด 3 ไฟล์');
      const attachments=leaveExtrasAvailable?await readApprovalFiles(files):[];
      const leaveType=form.querySelector('#sbLeaveType').value,reason=form.querySelector('#sbLeaveReason').value.trim()||null;
      const {error}=leaveExtrasAvailable
        ?await client.rpc('employee_submit_leave',{p_leave_type:leaveType,p_start_date:start,p_end_date:end,p_duration_part:durationPart,p_reason:reason,p_attachments:attachments})
        :await client.from('leave_requests').insert({company_id:profile.company_id,employee_id:employee.id,leave_type:leaveType,start_date:start,end_date:end,reason,status:'pending'});
      if(error)throw error;
      await reloadData(); renderLeaveView(root.querySelector('#sbView')); showMessage('#sbGlobalMessage','ส่งคำขอลาแล้ว','success');
    } catch(error) { showMessage('#sbLeaveMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function bindLeaveDecisions(container) {
    container.querySelectorAll('[data-leave-approve],[data-leave-reject]').forEach(button=>button.addEventListener('click',async()=>{
      if(!roleIsHr(profile)||loading)return;
      const approved=button.hasAttribute('data-leave-approve'),id=button.dataset.leaveApprove||button.dataset.leaveReject;
      let decision_note=null;
      if(!approved){decision_note=window.prompt('ระบุเหตุผลที่ไม่อนุมัติ');if(decision_note===null)return;if(!decision_note.trim()){showMessage('#sbGlobalMessage','กรุณาระบุเหตุผล','error');return;}}
      setLoading(true);
      try {
        const {data,error}=await client.from('leave_requests').update({status:approved?'approved':'rejected',decided_by:session.id,decided_at:new Date().toISOString(),decision_note}).eq('id',id).eq('status','pending').select('id');
        if(error)throw error;
        if(!data?.length){showMessage('#sbGlobalMessage','คำขอนี้ถูกดำเนินการไปแล้ว กรุณาโหลดรายการใหม่','error');await reloadData();renderView();return;}
        await reloadData();renderView();showMessage('#sbGlobalMessage',approved?'อนุมัติคำขอแล้ว':'บันทึกผลไม่อนุมัติแล้ว','success');
      } catch(error) { showMessage('#sbGlobalMessage',errorText(error),'error'); }
      finally { setLoading(false); }
    }));
    container.querySelectorAll('[data-leave-cancel]').forEach(button=>button.addEventListener('click',async()=>{
      if(roleIsHr(profile)||loading)return;
      if(!window.confirm('ยกเลิกคำขอลานี้หรือไม่?'))return;
      setLoading(true);
      try {
        const {error}=await client.rpc('employee_cancel_leave',{request_id:button.dataset.leaveCancel});
        if(error)throw error;
        await reloadData();renderView();showMessage('#sbGlobalMessage','ยกเลิกคำขอลาแล้ว','success');
      } catch(error) { showMessage('#sbGlobalMessage',errorText(error),'error'); }
      finally { setLoading(false); }
    }));
  }

  async function signIn(event) {
    event.preventDefault(); const form=event.currentTarget, email=form.querySelector('#sbEmail').value.trim(),password=form.querySelector('#sbPassword').value;
    const button=form.querySelector('button[type="submit"]'); button.disabled=true; button.textContent='กำลังเข้าสู่ระบบ…';
    try {
      const {error}=await client.auth.signInWithPassword({email,password});
      if(error){renderRealLogin(errorText(error));return;}
      await loadUserContext();
    } catch(error){await client.auth.signOut();renderRealLogin(errorText(error));}
  }

  async function signOut() { await client.auth.signOut(); session=null;profile=null;employee=null;attendance=[];leaves=[];employees=[];announcementPopupShownForSession=false;activeView='home';renderLogin(); }
  function setLoading(value){loading=value;root.querySelectorAll('button').forEach(button=>{if(button.id!=='sbSignOut')button.disabled=value;});}
  const todayISO=()=>bangkokDate();

  async function start() {
    document.getElementById('demoLogin').hidden=true;
    document.getElementById('appShell').hidden=true;
    root.hidden=false;
    if(!cfg?.url||!cfg?.publishableKey||!sdk?.createClient){renderLogin('ตั้งค่า Supabase client ไม่ครบ หรือโหลด Supabase SDK ไม่สำเร็จ');return;}
    client=sdk.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    root.innerHTML='<div class="sb-shell"><section class="sb-card sb-login">กำลังเชื่อมต่อ WorkTime…</section></div>';
    try{const {data:{session:current}}=await client.auth.getSession();if(current)await loadUserContext();else renderLogin();}
    catch(error){renderLogin(errorText(error));}
    client.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){session=null;profile=null;employee=null;renderLogin();}});
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
