(() => {
  'use strict';
  const root = document.getElementById('supabaseApp');
  const cfg = window.WORKTIME_SUPABASE_CONFIG;
  const sdk = window.supabase;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bangkokDate = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const addBusinessDays = (iso,count) => { const [year,month,day]=iso.split('-').map(Number),date=new Date(Date.UTC(year,month-1,day));let added=0;while(added<count){date.setUTCDate(date.getUTCDate()+1);const weekday=date.getUTCDay();if(weekday!==0&&weekday!==6)added++;}return date.toISOString().slice(0,10); };
  const dateText = value => value ? new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeZone:'Asia/Bangkok'}).format(new Date(`${value}T12:00:00+07:00`)) : '—';
  const timeText = value => value ? new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Bangkok'}).format(new Date(value)) : '—';
  const roleIsHr = profile => ['hr','admin'].includes(profile?.app_role);
  const statusTh = value => ({pending:'รออนุมัติ',approved:'อนุมัติ',rejected:'ไม่อนุมัติ',cancelled:'ยกเลิก'})[value] || value;
  const showMessage = (target, message, type='') => { const el = document.querySelector(target); if (!el) return; el.textContent = message || ''; el.className = `sb-status${type ? ` ${type}` : ''}`; el.hidden = !message; };
  let client, session, profile, employee, activeView='home', loading=false, activeShiftDepartmentId='', headerClockTimer, pushSdkPromise=null;
  let employees=[], attendance=[], leaves=[], teamLeaveCalendar=[], departments=[], approvalRequests=[], announcements=[], shifts=[], shiftAssignments=[], payrollRecords=[], compensation=[], companySettings=null;
  let approvalsAvailable=false, announcementsAvailable=false, payrollAvailable=false, settingsAvailable=false, employeeExtrasAvailable=false, editingAnnouncementId='', editingEmployeeId='';
  const approvalLabels={ot:'ทำงานล่วงเวลา (OT)',ot_workday:'ขอโอทีวันทำงาน',ot_holiday:'ขอโอทีวันหยุด',holiday_work:'ขอทำงานวันหยุด',outside_work:'ขออนุมัติทำงานนอกสถานที่',time_certification:'ขอรับรองสถานที่และเวลาทำงานนอกสถานที่',expense_transport:'เบิกค่ารถหรือค่าพาหนะ',expense_meal:'เบิกค่าอาหารและเครื่องดื่ม',expense_entertain:'เบิกค่า Entertain',expense_event:'เบิกค่า Event',expense_other:'เบิกค่าใช้จ่ายอื่น ๆ',time_adjust:'ปรับปรุงเวลาเข้า–ออก',shift_change:'เปลี่ยนกะทำงาน',offday_change:'เปลี่ยนกะวันหยุด',document:'ขอเอกสารบริษัท',special_earning:'ขอเงินได้พิเศษหรือรางวัล',profile_change:'ขอแก้ไขข้อมูลส่วนตัว'};
  const documentTypes=['หนังสือรับรองการทำงาน','หนังสือรับรองเงินเดือน','สำเนาสัญญาจ้าง','แบบฟอร์มลาออก (กรอกวันทำงานวันสุดท้ายในรายละเอียด)','เอกสารรับรองการทำงานนอกสถานที่/ออกกอง','เอกสารอื่น ๆ'];
  const approvalFieldLabels={date:'วันที่',startTime:'เวลาเริ่ม',endTime:'เวลาสิ้นสุด',workLocation:'สถานที่ทำงาน',workStartTime:'เวลาเริ่มงาน',workEndTime:'เวลาเลิกงาน',workAssignment:'งานหรือภารกิจ',amount:'จำนวนเงิน',expenseDescription:'รายละเอียดค่าใช้จ่าย',requestedCheckIn:'เวลาเข้าใหม่',requestedCheckOut:'เวลาออกใหม่',effectiveMonth:'เดือนที่เริ่มมีผล',requestedShift:'กะที่ขอ',offDayOne:'วันหยุดวันแรก',offDayTwo:'วันหยุดวันที่สอง',documentType:'ประเภทเอกสาร',documentCopies:'จำนวนชุด',neededBy:'วันที่ต้องการ',earningType:'ประเภทรายได้',earningBase:'ฐานคำนวณ',earningRate:'อัตรา (%)',calculatedAmount:'ยอดคำนวณ',field:'ข้อมูลที่ต้องการแก้ไข',value:'ข้อมูลใหม่'};

  function errorText(error) {
    const message = String(error?.message || error || 'เกิดข้อผิดพลาด');
    if (/failed to fetch|networkerror/i.test(message)) return 'ติดต่อ Supabase ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตและการตั้งค่า URL';
    if (/relation .* does not exist|schema cache/i.test(message)) return 'ยังไม่ได้ติดตั้ง schema ของฐานข้อมูล หรือยังไม่ได้รีเฟรช Data API';
    if (/invalid login credentials/i.test(message)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    if (/row-level security|permission denied/i.test(message)) return 'ฐานข้อมูลปฏิเสธสิทธิ์ กรุณาตรวจสอบ migration และ RLS policies';
    return message;
  }

  function renderLogin(message='') {
    clearInterval(headerClockTimer);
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
    const items = hr
      ? [['home','▦','ภาพรวม'],['team','♙','จัดการพนักงาน'],['shifts','◷','จัดการกะ'],['calendar','▦','ตารางวันหยุดพนักงาน'],['leave','▣','คำขออนุมัติ'],['requests','▧','คำขออื่น ๆ'],['history','▤','ประวัติการลงเวลา'],['reports','▧','รายงาน'],['payroll','฿','สลิปและเงินเดือน'],['announcements','▣','จัดการประกาศ'],['settings','⚙','ตั้งค่าระบบ']]
      : [['home','⌂','หน้าแรกของฉัน'],['profile','♙','โปรไฟล์ของฉัน'],['history','▤','ประวัติของฉัน'],['leave','▣','คำขอลา'],['calendar','▦','ตารางวันหยุดแผนก'],['requests','▧','คำขออนุมัติ'],['announcements','▣','ประกาศข่าวสาร'],['payroll','฿','สลิปเงินเดือน']];
    const labels = Object.fromEntries(items.map(([key,,label])=>[key,label]));
    const activeLabel = labels[activeView] || (hr?'ภาพรวม':'หน้าแรกของฉัน');
    const now = new Date();
    const dateLabel = new Intl.DateTimeFormat('th-TH',{dateStyle:'full',timeZone:'Asia/Bangkok'}).format(now);
    const timeLabel = new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Bangkok'}).format(now);
    root.innerHTML = `<div class="sb-workspace"><aside class="sb-sidebar"><a class="sb-side-brand" href="#" aria-label="WorkTime หน้าหลัก"><span class="sb-mark">W</span><span><b>WorkTime</b><small>ระบบลงเวลาพนักงาน</small><small>บริษัท วันดี ออนไลน์ จำกัด</small></span></a><div class="sb-side-caption">เมนูหลัก</div><nav class="sb-nav" aria-label="เมนูหลัก">${items.map(([key,icon,label])=>`<button type="button" data-view="${key}" class="${activeView===key?'active':''}"><span aria-hidden="true">${icon}</span>${label}</button>`).join('')}</nav><div class="sb-sidebar-foot"><span>ข้อมูลบริษัท</span><p>ข้อมูลบันทึกผ่านระบบ Supabase</p></div></aside><main class="sb-main"><header class="sb-topbar"><div><div class="sb-breadcrumb">ระบบจัดการ <span>/</span> <b>${activeLabel}</b></div><div class="sb-top-title">${activeView==='home'&&hr?'ภาพรวมการลงเวลา':activeLabel}</div></div><div class="sb-topbar-right"><div class="sb-live-clock"><span class="sb-live-dot"></span><span id="sbClockDate">${dateLabel}</span><b id="sbClockTime">${timeLabel}</b></div><span class="sb-user">${esc(profile.full_name)}</span><button class="sb-button secondary" id="sbSignOut">ออกจากระบบ</button></div></header><div class="sb-content"><div id="sbGlobalMessage" class="sb-status" hidden></div><section id="sbView" aria-live="polite"></section><p class="sb-footer-note">ข้อมูลในหน้านี้อ่านและบันทึกกับ Supabase โดยตรง</p></div></main></div>`;
    clearInterval(headerClockTimer);
    headerClockTimer=setInterval(()=>{const date=document.getElementById('sbClockDate'),time=document.getElementById('sbClockTime'),current=new Date();if(date)date.textContent=new Intl.DateTimeFormat('th-TH',{dateStyle:'full',timeZone:'Asia/Bangkok'}).format(current);if(time)time.textContent=new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Bangkok'}).format(current);},1000);
    root.querySelector('#sbSignOut').addEventListener('click', signOut);
    root.querySelector('.sb-content')?.insertAdjacentHTML('afterbegin',`<section class="sb-push-panel"><div><b>การแจ้งเตือนบนมือถือ</b><p id="sbPushStatus">${cfg?.oneSignalAppId?'กำลังเตรียมการแจ้งเตือน…':'รอผู้ดูแลตั้งค่า OneSignal ก่อนเปิดใช้'}</p></div><button class="sb-button" id="sbEnablePush" type="button" disabled>เปิดรับการแจ้งเตือน</button></section>`);
    root.querySelector('#sbEnablePush')?.addEventListener('click', enablePushNotifications);
    root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { activeView=button.dataset.view; shell(); }));
    renderView();
  }

  async function loadUserContext() {
    const {data:{user},error:userError}=await client.auth.getUser();
    if (userError || !user) { session=null; profile=null; employee=null; renderLogin(); return; }
    session=user;
    const {data:p,error:pError}=await client.from('profiles').select('user_id,company_id,full_name,app_role,active').eq('user_id',user.id).maybeSingle();
    if (pError) throw pError;
    if (!p || !p.active) { await client.auth.signOut(); renderLogin('บัญชีนี้ยังไม่ได้เปิดใช้งานในระบบ กรุณาติดต่อ HR'); return; }
    profile=p;
    const {data:e,error:eError}=await client.from('employees').select('id,company_id,department_id,employee_code,full_name,nickname,position,employee_type,start_date,status,user_id').eq('user_id',user.id).maybeSingle();
    if (eError) throw eError;
    employee=e;
    if (!roleIsHr(p) && (!e || e.status!=='active')) { await client.auth.signOut(); profile=null; session=null; employee=null; renderLogin('ยังไม่มีข้อมูลพนักงานที่ใช้งานได้ซึ่งผูกกับบัญชีนี้'); return; }
    await reloadData();
    shell();
    if (cfg?.oneSignalAppId) void initializePush().then(updatePushPanel);
  }

  function initializePush() {
    if (!cfg?.oneSignalAppId || !session?.id) return Promise.resolve(null);
    if (pushSdkPromise) return pushSdkPromise;
    pushSdkPromise = new Promise(resolve => {
      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(async OneSignal => {
        try {
          await OneSignal.init({appId:cfg.oneSignalAppId});
          await OneSignal.login(session.id);
          resolve(OneSignal);
        } catch (error) { console.warn('OneSignal initialization failed', error); pushSdkPromise=null; resolve(null); }
      });
    });
    return pushSdkPromise;
  }

  async function enablePushNotifications() {
    const button=root.querySelector('#sbEnablePush'),status=root.querySelector('#sbPushStatus');
    if(!button||!cfg?.oneSignalAppId)return;
    button.disabled=true; status.textContent='กำลังเตรียมการแจ้งเตือน…';
    try {
      const OneSignal=await initializePush();
      if(!OneSignal)throw new Error('โหลดระบบแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่');
      if(!OneSignal.Notifications.isPushSupported())throw new Error('เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือนบนเว็บ');
      if('Notification' in window&&Notification.permission==='denied')throw new Error('การแจ้งเตือนถูกปฏิเสธไว้ กรุณาเปิดสิทธิ์ให้ WorkTime ในการตั้งค่าเบราว์เซอร์');
      await OneSignal.Notifications.requestPermission();
      await OneSignal.User.PushSubscription.optIn();
      updatePushPanel(OneSignal);
      if(!OneSignal.Notifications.permission)status.textContent='ยังไม่ได้อนุญาตการแจ้งเตือน';
    } catch(error) { status.textContent=error.message||'เปิดการแจ้งเตือนไม่สำเร็จ'; }
    finally { button.disabled=false; }
  }

  function updatePushPanel(OneSignal) {
    const button=root.querySelector('#sbEnablePush'),status=root.querySelector('#sbPushStatus');
    if(!button||!status)return;
    button.disabled=false;
    if(!OneSignal){status.textContent='เตรียมระบบแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่';return;}
    const subscribed=!!OneSignal.User.PushSubscription.optedIn&&!!OneSignal.Notifications.permission;
    status.textContent=subscribed?'เปิดรับการแจ้งเตือนแล้วบนอุปกรณ์นี้':'กดปุ่มเพื่ออนุญาตรับแจ้งเตือนคำขอและผลการพิจารณา';
    button.textContent=subscribed?'เปิดรับแล้ว':'เปิดรับการแจ้งเตือน';
  }

  async function sendRequestPush(table,event,requestId) {
    if(!cfg?.oneSignalAppId||!requestId)return;
    try {
      const {error}=await client.functions.invoke('notify-worktime-request',{body:{table,event,requestId}});
      if(error)console.warn('Notification delivery was not completed',error);
    } catch(error) { console.warn('Notification delivery was not completed',error); }
  }

  async function reloadData() {
    const today=bangkokDate();
    const queries=[
      loadEmployeeRows(),
      client.from('attendance').select('id,employee_id,work_date,clock_in_at,clock_out_at,source').gte('work_date',new Date(Date.now()-35*86400000).toISOString().slice(0,10)).order('work_date',{ascending:false}),
      client.from('attendance').select('id,employee_id,work_date,clock_in_at,clock_out_at,source').is('clock_out_at',null),
      client.from('leave_requests').select('id,company_id,employee_id,leave_type,start_date,end_date,reason,status,decided_by,decided_at,decision_note,created_at,updated_at').order('created_at',{ascending:false}).limit(200),
      client.from('departments').select('id,name').order('name'),
      client.from('approval_requests').select('id,company_id,employee_id,request_type,fields,details,attachments,status,reviewed_by,reviewed_at,review_reason,result_attachments,document_completed_at,document_completed_by,created_at,updated_at').order('created_at',{ascending:false}).limit(200),
      client.from('announcements').select('id,company_id,title,content,image_url,related_start,related_end,related_start_time,related_end_time,display_start,display_end,status,attachments,created_by,updated_by,created_at,updated_at').order('display_start',{ascending:false}).limit(200),
      client.from('shifts').select('id,company_id,name,work_start,work_end,late_grace_minutes,active').order('name'),
      client.from('employee_shifts').select('id,company_id,employee_id,shift_id,effective_from,effective_to').order('effective_from',{ascending:false}),
      client.from('payroll_records').select('id,company_id,employee_id,pay_period,version,base_salary,special_earnings,gross_income,prepared_by,created_at').order('pay_period',{ascending:false}).limit(500),
      client.from('employee_compensation').select('employee_id,monthly_salary,currency_code'),
      client.from('company_settings').select('company_id,settings,annual_leave_quota').maybeSingle(),
      client.rpc('employee_leave_calendar')
    ];
    const results=await Promise.all(queries);
    const requiredBad=results.slice(0,5).find(result=>result.error); if (requiredBad) throw requiredBad.error;
    const approvalResult=results[5],announcementResult=results[6],payrollResult=results[9],settingsResult=results[11],calendarResult=results[12],missingTable=error=>error&&/PGRST205|42P01|could not find the table|relation .* does not exist/i.test(`${error.code||''} ${error.message||''}`);
    if(calendarResult.error&&/PGRST202|42883|could not find the function|function .* does not exist/i.test(`${calendarResult.error.code||''} ${calendarResult.error.message||''}`))teamLeaveCalendar=[];
    else if(calendarResult.error)throw calendarResult.error;else teamLeaveCalendar=calendarResult.data||[];
    if(missingTable(approvalResult.error)){approvalsAvailable=false;approvalRequests=[];}else if(approvalResult.error)throw approvalResult.error;else{approvalsAvailable=true;approvalRequests=approvalResult.data||[];}
    if(missingTable(announcementResult.error)){announcementsAvailable=false;announcements=[];}else if(announcementResult.error)throw announcementResult.error;else{announcementsAvailable=true;announcements=announcementResult.data||[];}
    if(missingTable(payrollResult.error)){payrollAvailable=false;payrollRecords=[];}else if(payrollResult.error)throw payrollResult.error;else{payrollAvailable=true;payrollRecords=payrollResult.data||[];}
    if(missingTable(settingsResult.error)){settingsAvailable=false;companySettings=null;}else if(settingsResult.error)throw settingsResult.error;else{settingsAvailable=true;companySettings=settingsResult.data||null;}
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
      payrollRecords=payrollRecords.filter(row=>row.employee_id===employee.id);
      compensation=[];
    }
    employee=employees.find(row=>row.id===employee?.id)||employee;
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
    root.querySelectorAll('.sb-nav button').forEach(button=>button.classList.toggle('active',button.dataset.view===activeView));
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
    const grouped=new Map();for(const row of leaves){const item=grouped.get(row.leave_type)||{total:0,pending:0,approved:0,used:0};item.total++;if(row.status==='pending')item.pending++;if(row.status==='approved'){item.approved++;item.used+=Math.max(1,Math.floor((new Date(`${row.end_date}T12:00:00+07:00`)-new Date(`${row.start_date}T12:00:00+07:00`))/86400000)+1);}grouped.set(row.leave_type,item);}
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

  function renderLeaveView(view) {
    const hr=roleIsHr(profile);
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>${hr?'คำขอลาที่ต้องพิจารณา':'ส่งคำขอลา'}</h2>${hr?'<p class="sb-subtle">อนุมัติหรือไม่อนุมัติคำขอจากข้อมูลในฐานข้อมูล</p>':`<form class="sb-form" id="sbLeaveForm"><label for="sbLeaveType">ประเภทการลา</label><select class="sb-input" id="sbLeaveType" required><option value="ลาป่วย">ลาป่วย</option><option value="ลากิจ">ลากิจ</option><option value="ลาพักร้อน">ลาพักร้อน</option><option value="ลาอื่น ๆ">ลาอื่น ๆ</option></select><div class="sb-form-grid"><div><label for="sbLeaveStart">วันเริ่ม</label><input class="sb-input" id="sbLeaveStart" type="date" min="${todayISO()}" required></div><div><label for="sbLeaveEnd">วันสิ้นสุด</label><input class="sb-input" id="sbLeaveEnd" type="date" min="${todayISO()}" required></div></div><label for="sbLeaveReason">เหตุผล</label><textarea class="sb-input" id="sbLeaveReason" rows="3" maxlength="1000" required></textarea><div id="sbLeaveMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอลา</button></form>`}</section><section class="sb-card"><h2>${hr?'สรุปสถานะ':'สถานะคำขอของฉัน'}</h2>${renderLeaveTable(leaves,employees,hr)}</section>${hr?`<section class="sb-card sb-wide"><h2>รายการทั้งหมด</h2>${renderLeaveTable(leaves,employees,true)}</section>`:''}</div>`;
    view.querySelector('#sbLeaveForm')?.addEventListener('submit',submitLeave);
    bindLeaveDecisions(view);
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
    if(type==='document')return [['documentType','ประเภทเอกสาร','select'],['documentCopies','จำนวนชุด','number'],['neededBy','ต้องการภายในวันที่','date']];
    if(type==='special_earning')return [['date','วันที่','date'],['earningType','ประเภทรายได้','text'],['earningBase','ฐานคำนวณ (บาท)','number'],['earningRate','อัตรา (%)','number']];
    return [];
  }

  async function submitProfileChangeRequest(event) {
    event.preventDefault(); if(loading||!employee?.id||roleIsHr(profile))return;
    const form=event.currentTarget,field=form.querySelector('#sbProfileChangeField').value,value=form.querySelector('#sbProfileChangeValue').value.trim();
    if(!value){showMessage('#sbProfileChangeMessage','กรุณากรอกข้อมูลใหม่ที่ต้องการ','error');return;}
    setLoading(true);
    try {
      const {data,error}=await client.from('approval_requests').insert({company_id:profile.company_id,employee_id:employee.id,request_type:'profile_change',fields:{field,value},details:form.querySelector('#sbProfileChangeDetails').value.trim(),attachments:[],status:'pending'}).select('id').single();
      if(error)throw error;
      void sendRequestPush('approval_requests','created',data?.id);
      await reloadData();renderProfileView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ส่งคำขอแก้ไขข้อมูลให้ HR แล้ว','success');
    } catch(error) { showMessage('#sbProfileChangeMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function renderApprovalsView(view) {
    const hr=roleIsHr(profile);
    if(!approvalsAvailable){view.innerHTML='<section class="sb-card"><h2>คำขออนุมัติ</h2><div class="sb-status error">ตารางคำขออนุมัติยังไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const fields=`<div class="sb-form-grid" id="sbApprovalFields"></div>`;
    view.innerHTML=`<div class="sb-grid">${hr?'':`<section class="sb-card"><h2>ส่งคำขอใหม่</h2><form class="sb-form" id="sbApprovalForm"><label for="sbApprovalType">ประเภทคำขอ</label><select class="sb-input" id="sbApprovalType" required>${Object.entries(approvalLabels).map(([value,label])=>`<option value="${value}">${esc(label)}</option>`).join('')}</select>${fields}<label for="sbApprovalDetails">รายละเอียดเพิ่มเติม</label><textarea class="sb-input" id="sbApprovalDetails" maxlength="2000" rows="3"></textarea><label for="sbApprovalFiles">ไฟล์แนบ (สูงสุด 4 ไฟล์, 2 MB รวม)</label><input class="sb-input" id="sbApprovalFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple><div id="sbApprovalMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอ</button></form></section>`}<section class="sb-card ${hr?'sb-wide':''}"><h2>${hr?'คำขอจากพนักงาน':'คำขอของฉัน'}</h2>${hr&&approvalRequests.some(row=>row.request_type==='document')?'<p class="sb-subtle sb-document-notice">การขอเอกสารต่างๆ ต้องแจ้งล่วงหน้า 3 วันทาการ</p>':''}${renderApprovalTable(approvalRequests,hr)}</section></div>`;
    if(!hr){const type=view.querySelector('#sbApprovalType');type.addEventListener('change',()=>renderApprovalFields(view.querySelector('#sbApprovalFields'),type.value));renderApprovalFields(view.querySelector('#sbApprovalFields'),type.value);view.querySelector('#sbApprovalForm').addEventListener('submit',submitApprovalRequest);}
    bindApprovalDecisions(view);
  }

  function renderApprovalFields(container,type) {
    container.innerHTML=approvalFieldSpec(type).map(([name,label,inputType])=>inputType==='select'?`<div><label for="sbApproval_${name}">${esc(label)}</label><select class="sb-input" id="sbApproval_${name}" name="${name}" required><option value="">เลือกประเภทเอกสาร</option>${documentTypes.map(item=>`<option value="${esc(item)}">${esc(item)}</option>`).join('')}</select></div>`:`<div><label for="sbApproval_${name}">${esc(label)}</label><input class="sb-input" id="sbApproval_${name}" name="${name}" type="${inputType}" ${inputType==='number'?(name==='documentCopies'?'min="1" max="20" step="1" value="1" required':'min="0" step="0.01"'):name==='neededBy'?`min="${addBusinessDays(bangkokDate(),3)}" required`:''}></div>`).join('')+(type==='document'?'<p class="sb-subtle sb-document-notice">การขอเอกสารต่างๆ ต้องแจ้งล่วงหน้า 3 วันทาการ</p>':'');
  }

  function renderApprovalTable(rows,canReview) {
    const fileLinks=(files,label)=>{
      const links=(files||[]).map(file=>['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)&&String(file.data||'').startsWith(`data:${file.type};base64,`)?`<a href="${esc(file.data)}" target="_blank" rel="noopener">เปิด ${esc(file.name||'ไฟล์แนบ')} ↗</a>`:'').filter(Boolean);
      return links.length?`<small class="sb-subtle"><br>${esc(label)}: ${links.join(' · ')}</small>`:'';
    };
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr>${canReview?'<th>พนักงาน</th><th>แผนก</th>':''}<th>ประเภท</th><th>รายละเอียดและเอกสาร</th><th>สถานะ</th><th>ส่งเมื่อ</th>${canReview?'<th>พิจารณา</th>':''}</tr></thead><tbody>${rows.map(row=>{
      const fields=row.fields||{},summary=Object.entries(fields).filter(([key,value])=>key!=='hrManagerSignature'&&value!==''&&value!=null).map(([key,value])=>`${approvalFieldLabels[key]||key}: ${value}`).join(' · '),employeeFiles=row.attachments||[],resultFiles=row.result_attachments||[],isDocument=row.request_type==='document';
      const resultUpload=canReview&&isDocument&&row.status==='approved'?`<div class="sb-result-upload"><input class="sb-input" type="file" data-approval-result-files="${esc(row.id)}" accept=".pdf,image/png,image/jpeg,image/webp" multiple><small>แนบเอกสาร HR ตอบกลับ (สูงสุด 4 ไฟล์รวม, 2 MB)</small></div>`:'';
      const decisions=row.status==='pending'?`${isDocument?`<label class="sb-document-signature">ลงชื่อผู้จัดการแผนกทรัพยากรบุคคล<input class="sb-input" data-approval-signature="${esc(row.id)}" maxlength="120" required placeholder="พิมพ์ชื่อเพื่อยืนยัน"></label>`:''}<button class="sb-button" data-approval-approve="${esc(row.id)}">อนุมัติ</button> <button class="sb-button danger" data-approval-reject="${esc(row.id)}">ไม่อนุมัติ</button>`:canReview&&isDocument&&row.status==='approved'?`<button class="sb-button secondary" data-document-pdf="${esc(row.id)}">ส่งออก PDF สำหรับประทับตรา</button>`:'—';
      const signature=row.fields?.hrManagerSignature?`<small class="sb-subtle"><br>ลงชื่อผู้จัดการ HR: ${esc(row.fields.hrManagerSignature)}</small>`:'';
      return `<tr><td>${esc(approvalLabels[row.request_type]||row.request_type)}</td><td>${esc(summary||row.details||'—')}${signature}${row.details?`<small class="sb-subtle"><br>รายละเอียด/เหตุผล: ${esc(row.details)}</small>`:''}${fileLinks(employeeFiles,'ไฟล์จากพนักงาน')}${fileLinks(resultFiles,'เอกสารจาก HR')}${resultUpload}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span>${row.review_reason?`<div class="sb-rejection-reason"><b>เหตุผลที่ไม่อนุมัติ</b><p>${esc(row.review_reason)}</p></div>`:''}</td><td>${dateText(String(row.created_at||'').slice(0,10))}</td>${canReview?`<td>${decisions}</td>`:''}</tr>`;
    }).join('')||`<tr><td colspan="${canReview?5:4}" class="sb-empty">ยังไม่มีคำขอ</td></tr>`}</tbody></table></div>`;
  }

  function printApprovedDocumentPdf(row) {
    const employeeRow=employees.find(item=>item.id===row.employee_id),fields=row.fields||{},printWindow=window.open('','_blank');
    if(!printWindow){showMessage('#sbGlobalMessage','เบราว์เซอร์บล็อกหน้าต่าง PDF กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง','error');return;}
    printWindow.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>คำขอเอกสาร-${esc(row.id)}</title><style>@page{size:A4;margin:20mm}body{font-family:Arial,sans-serif;color:#18283d;padding:12px;line-height:1.65}h1{text-align:center;font-size:22px;margin:0 0 24px}.meta{color:#64748b;text-align:center;margin-bottom:24px}.row{padding:10px 0;border-bottom:1px solid #d7dee8}.label{display:inline-block;width:180px;color:#53657d}.signature{display:flex;justify-content:space-between;gap:35px;margin-top:65px}.signbox{width:48%;text-align:center;border-top:1px solid #334155;padding-top:8px}.stamp{height:105px;width:145px;margin:20px 0 0 auto;border:1px dashed #98a4b5;display:grid;place-items:center;color:#64748b}small{color:#64748b}</style></head><body><h1>ใบอนุมัติคำขอเอกสาร</h1><div class="meta">สำหรับนำไปประทับตราบริษัท</div><div class="row"><span class="label">ชื่อพนักงาน</span>${esc(employeeRow?.full_name||'—')}</div><div class="row"><span class="label">รหัสพนักงาน / แผนก</span>${esc(employeeRow?.employee_code||'—')} / ${esc(departments.find(item=>item.id===employeeRow?.department_id)?.name||'—')}</div><div class="row"><span class="label">ประเภทเอกสาร</span>${esc(fields.documentType||'เอกสารบริษัท')}</div><div class="row"><span class="label">จำนวนฉบับ</span>${esc(fields.documentCopies||'1')} ฉบับ</div><div class="row"><span class="label">วันที่ต้องการ</span>${esc(fields.neededBy?dateText(fields.neededBy):'—')}</div><div class="row"><span class="label">รายละเอียดเพิ่มเติม</span>${esc(row.details||'—')}</div><div class="row"><span class="label">สถานะ</span>อนุมัติแล้ว · ${dateText(String(row.reviewed_at||'').slice(0,10))}</div><div class="signature"><div class="signbox">${esc(fields.hrManagerSignature)}<br><small>ผู้จัดการแผนกทรัพยากรบุคคล</small></div><div class="signbox">ผู้มีอำนาจลงนาม<br><small>ประทับตราบริษัท</small></div></div><div class="stamp">พื้นที่ประทับตราบริษัท</div><script>window.onload=()=>window.print();</script></body></html>`);printWindow.document.close();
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
    if(type==='document'&&(!documentTypes.includes(fields.documentType)||!fields.neededBy||fields.neededBy<addBusinessDays(bangkokDate(),3)||!Number.isInteger(Number(fields.documentCopies))||Number(fields.documentCopies)<1||Number(fields.documentCopies)>20)){showMessage('#sbApprovalMessage','เลือกประเภทเอกสาร จำนวนฉบับ และวันที่ต้องการ โดยแจ้งล่วงหน้าอย่างน้อย 3 วันทำการ','error');return;}
    if(['ot','ot_workday','ot_holiday','holiday_work'].includes(type)){if(!fields.date||!fields.startTime||!fields.endTime||fields.startTime===fields.endTime){showMessage('#sbApprovalMessage','กรุณาระบุวันที่ เวลาเริ่ม และเวลาสิ้นสุดให้ครบ','error');return;}const [sh,sm]=fields.startTime.split(':').map(Number),[eh,em]=fields.endTime.split(':').map(Number);let minutes=eh*60+em-(sh*60+sm);if(minutes<0)minutes+=1440;if(minutes<=0||minutes>18*60){showMessage('#sbApprovalMessage','ตรวจสอบช่วงเวลา OT (สูงสุด 18 ชั่วโมงต่อคำขอ)','error');return;}}
    if(['outside_work','time_certification'].includes(type)&&(!fields.date||!fields.workLocation||!fields.workStartTime||!fields.workEndTime||!fields.workAssignment||fields.workEndTime<=fields.workStartTime)){showMessage('#sbApprovalMessage','กรุณาระบุวันที่ สถานที่ เวลาเริ่ม–เลิก และภารกิจให้ครบ โดยเวลาเลิกต้องอยู่หลังเวลาเริ่ม','error');return;}
    if(type==='time_adjust'&&!fields.requestedCheckIn&&!fields.requestedCheckOut){showMessage('#sbApprovalMessage','ระบุเวลาเข้าใหม่หรือเวลาออกใหม่อย่างน้อยหนึ่งรายการ','error');return;}
    if(type==='offday_change'&&fields.offDayOne===fields.offDayTwo){showMessage('#sbApprovalMessage','วันหยุดสองวันต้องไม่ซ้ำกัน','error');return;}
    if(type==='special_earning')fields.calculatedAmount=(Number(fields.earningBase)||0)*(Number(fields.earningRate)||0)/100;
    setLoading(true);
    try {
      const attachments=await readApprovalFiles(form.querySelector('#sbApprovalFiles').files);
      const {data,error}=await client.from('approval_requests').insert({company_id:profile.company_id,employee_id:employee.id,request_type:type,fields,details:form.querySelector('#sbApprovalDetails').value.trim(),attachments,status:'pending'}).select('id').single();
      if(error)throw error;
      void sendRequestPush('approval_requests','created',data?.id);
      await reloadData();renderApprovalsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ส่งคำขอแล้ว','success');
    } catch(error) { showMessage('#sbApprovalMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function bindApprovalDecisions(container) {
    container.querySelectorAll('[data-document-pdf]').forEach(button=>button.addEventListener('click',()=>{const row=approvalRequests.find(item=>item.id===button.dataset.documentPdf);if(row?.request_type==='document'&&row.status==='approved')printApprovedDocumentPdf(row);}));
    container.querySelectorAll('[data-approval-approve],[data-approval-reject]').forEach(button=>button.addEventListener('click',async()=>{
      if(!roleIsHr(profile)||loading)return;
      const approved=button.hasAttribute('data-approval-approve'),id=button.dataset.approvalApprove||button.dataset.approvalReject;
      const request=approvalRequests.find(item=>item.id===id),signature=approved&&request?.request_type==='document'?button.closest('tr')?.querySelector('[data-approval-signature]')?.value?.trim():'';
      if(approved&&request?.request_type==='document'&&!signature){showMessage('#sbGlobalMessage','กรุณาลงชื่อผู้จัดการแผนกทรัพยากรบุคคลก่อนอนุมัติ','error');return;}
      let review_reason=null;
      if(!approved){review_reason=window.prompt('ระบุเหตุผลที่ไม่อนุมัติ');if(review_reason===null)return;if(!review_reason.trim()){showMessage('#sbGlobalMessage','กรุณาระบุเหตุผล','error');return;}}
      setLoading(true);
      try {
        const fields=approved&&request?.request_type==='document'?{...(request.fields||{}),hrManagerSignature:signature}:request?.fields;
        const {data,error}=await client.from('approval_requests').update({status:approved?'approved':'rejected',reviewed_by:session.id,reviewed_at:new Date().toISOString(),review_reason,...(fields?{fields}:{})}).eq('id',id).eq('status','pending').select('id');
        if(error)throw error;
        if(!data?.length){showMessage('#sbGlobalMessage','คำขอนี้ถูกดำเนินการไปแล้ว กรุณาโหลดรายการใหม่','error');await reloadData();renderView();return;}
        void sendRequestPush('approval_requests','reviewed',id);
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
        void sendRequestPush('approval_requests','completed',id);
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
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>${edited?'แก้ไขประกาศ':'สร้างประกาศ'}</h2><form class="sb-form" id="sbAnnouncementForm"><label for="sbAnnouncementTitle">หัวข้อ</label><input class="sb-input" id="sbAnnouncementTitle" maxlength="200" required value="${esc(edited?.title||'')}"><label for="sbAnnouncementContent">เนื้อหา</label><textarea class="sb-input" id="sbAnnouncementContent" maxlength="12000" rows="5" required>${esc(edited?.content||'')}</textarea><label for="sbAnnouncementImage">URL ภาพประกอบ (ถ้ามี)</label><input class="sb-input" id="sbAnnouncementImage" type="url" value="${esc(edited?.image_url||'')}"><div class="sb-form-grid"><div><label for="sbAnnouncementStart">เริ่มแสดง</label><input class="sb-input" id="sbAnnouncementStart" type="datetime-local" required value="${toLocalInput(edited?.display_start)}"></div><div><label for="sbAnnouncementEnd">สิ้นสุดการแสดง</label><input class="sb-input" id="sbAnnouncementEnd" type="datetime-local" required value="${toLocalInput(edited?.display_end)}"></div><div><label for="sbRelatedStart">วันที่เกี่ยวข้อง</label><input class="sb-input" id="sbRelatedStart" type="date" value="${esc(edited?.related_start||'')}"></div><div><label for="sbRelatedEnd">ถึงวันที่</label><input class="sb-input" id="sbRelatedEnd" type="date" value="${esc(edited?.related_end||'')}"></div><div><label for="sbRelatedStartTime">เวลาเริ่มกิจกรรม</label><input class="sb-input" id="sbRelatedStartTime" type="time" value="${esc(String(edited?.related_start_time||'').slice(0,5))}"></div><div><label for="sbRelatedEndTime">เวลาสิ้นสุดกิจกรรม</label><input class="sb-input" id="sbRelatedEndTime" type="time" value="${esc(String(edited?.related_end_time||'').slice(0,5))}"></div></div><label for="sbAnnouncementFiles">ไฟล์แนบใหม่ (สูงสุด 3 ไฟล์, 2 MB รวม)</label><input class="sb-input" id="sbAnnouncementFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple><label><input id="sbAnnouncementPublished" type="checkbox" ${edited?.status==='published'?'checked':''}> เผยแพร่ให้พนักงานเห็น</label><div id="sbAnnouncementMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${edited?'บันทึกประกาศ':'สร้างประกาศ'}</button>${edited?'<button class="sb-button secondary" type="button" id="sbAnnouncementCancelEdit">ยกเลิกการแก้ไข</button>':''}</form></section><section class="sb-card"><h2>รายการประกาศ</h2>${announcements.map(item=>`<article class="sb-card" style="margin:12px 0"><b>${esc(item.title)}</b><p class="sb-subtle">${item.status==='published'?'เผยแพร่':'ฉบับร่าง'} · ${dateText(String(item.display_start).slice(0,10))}</p><button class="sb-button secondary" data-announcement-edit="${esc(item.id)}">แก้ไข</button> <button class="sb-button danger" data-announcement-delete="${esc(item.id)}">ลบ</button></article>`).join('')||'<div class="sb-empty">ยังไม่มีประกาศ</div>'}</section></div>`;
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
      const result=existing?await client.from('announcements').update(row).eq('id',existing.id).select('id').single():await client.from('announcements').insert({...row,created_by:session.id}).select('id').single();
      if(result.error)throw result.error;
      if(row.status==='published')void sendRequestPush('announcements','published',result.data?.id);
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
    view.innerHTML=`<div class="sb-grid">${employeeExtrasAvailable?`<section class="sb-card"><h2>${edited?'แก้ไขพนักงาน':'เพิ่มพนักงาน'}</h2><form id="sbEmployeeForm"><div class="sb-form-grid"><div><label for="sbEmployeeCode">รหัสพนักงาน</label><input class="sb-input" id="sbEmployeeCode" maxlength="40" required value="${esc(edited?.employee_code||'')}"></div><div><label for="sbEmployeeName">ชื่อ-นามสกุล</label><input class="sb-input" id="sbEmployeeName" maxlength="160" required value="${esc(edited?.full_name||'')}"></div><div><label for="sbEmployeeNickname">ชื่อเล่น</label><input class="sb-input" id="sbEmployeeNickname" maxlength="80" value="${esc(edited?.nickname||'')}"></div><div><label for="sbEmployeeAge">อายุ</label><input class="sb-input" id="sbEmployeeAge" type="number" min="18" max="80" value="${esc(edited?.age||'')}"></div><div><label for="sbEmployeeDepartment">แผนก</label><select class="sb-input" id="sbEmployeeDepartment"><option value="">ไม่ระบุ</option>${departments.map(department=>`<option value="${esc(department.id)}" ${edited?.department_id===department.id?'selected':''}>${esc(department.name)}</option>`).join('')}</select></div><div><label for="sbEmployeePosition">ตำแหน่ง</label><input class="sb-input" id="sbEmployeePosition" maxlength="120" value="${esc(edited?.position||'')}"></div><div><label for="sbEmployeeType">ประเภท</label><select class="sb-input" id="sbEmployeeType">${[['permanent','พนักงานประจำ'],['part_time','พาร์ทไทม์'],['intern','ฝึกงาน'],['contractor','สัญญาจ้าง']].map(([value,label])=>`<option value="${value}" ${edited?.employee_type===value?'selected':''}>${label}</option>`).join('')}</select></div><div><label for="sbEmployeeStart">วันเริ่มงาน</label><input class="sb-input" id="sbEmployeeStart" type="date" value="${esc(edited?.start_date||'')}"></div><div><label for="sbEmployeeSalary">เงินเดือนพื้นฐาน (บาท)</label><input class="sb-input" id="sbEmployeeSalary" type="number" min="0" step="0.01" value="${esc(edited?.monthly_salary??'')}"></div><div><label for="sbEmployeeStatus">สถานะ</label><select class="sb-input" id="sbEmployeeStatus"><option value="active" ${edited?.status==='active'?'selected':''}>ปฏิบัติงาน</option><option value="inactive" ${edited?.status==='inactive'?'selected':''}>ไม่ปฏิบัติงาน</option></select></div><div><label for="sbEmployeeWorkMode">รูปแบบงาน</label><input class="sb-input" id="sbEmployeeWorkMode" value="${esc(edited?.work_mode||'สำนักงาน')}"></div><div><label for="sbEmployeeShiftName">ชื่อกะอ้างอิง</label><input class="sb-input" id="sbEmployeeShiftName" value="${esc(edited?.shift_name||'')}"></div><div><label for="sbEmployeeWorkStart">เริ่มงานมาตรฐาน</label><input class="sb-input" id="sbEmployeeWorkStart" type="time" value="${esc(String(edited?.work_start||'').slice(0,5))}"></div><div><label for="sbEmployeeWorkEnd">เลิกงานมาตรฐาน</label><input class="sb-input" id="sbEmployeeWorkEnd" type="time" value="${esc(String(edited?.work_end||'').slice(0,5))}"></div></div><div id="sbEmployeeMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${edited?'บันทึกการแก้ไข':'เพิ่มพนักงาน'}</button>${edited?'<button class="sb-button secondary" type="button" id="sbEmployeeCancelEdit">ยกเลิก</button>':''}</form></section>`:'<section class="sb-card"><h2>จัดการพนักงาน</h2><div class="sb-status error">การเพิ่ม/แก้ไขพนักงานต้อง apply migration 202611140002_worktime_modules.sql ก่อน</div></section>'}<section class="sb-card ${employeeExtrasAvailable?'sb-wide':''}"><h2>รายชื่อพนักงาน</h2><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>รหัส</th><th>ชื่อ</th><th>แผนก</th><th>ตำแหน่ง</th><th>เงินเดือน</th><th>สถานะ</th><th>ลงเวลาวันนี้</th>${employeeExtrasAvailable?'<th>แก้ไข</th>':''}</tr></thead><tbody>${employees.map(person=>{const row=attendance.find(a=>a.employee_id===person.id&&a.work_date===today);return `<tr><td>${esc(person.employee_code)}</td><td>${esc(person.full_name)}</td><td>${esc(person.department_name||'—')}</td><td>${esc(person.position||'—')}</td><td>${person.monthly_salary==null?'—':currency(person.monthly_salary)}</td><td>${esc(person.status)}</td><td>${row?`${timeText(row.clock_in_at)}${row.clock_out_at?` – ${timeText(row.clock_out_at)}`:' · ยังไม่ออก'}`:'—'}</td>${employeeExtrasAvailable?`<td><button class="sb-button secondary" data-employee-edit="${esc(person.id)}">แก้ไข</button></td>`:''}</tr>`}).join('')||`<tr><td colspan="${employeeExtrasAvailable?8:7}" class="sb-empty">ยังไม่มีพนักงานในฐานข้อมูล</td></tr>`}</tbody></table></div><p class="sb-footer-note">การสร้างผู้ใช้ Auth และผูกบัญชีเข้ากับพนักงานยังต้องทำโดยผู้ดูแล Supabase</p></section></div>`;
    view.querySelector('#sbEmployeeForm')?.addEventListener('submit',saveEmployee);
    view.querySelector('#sbEmployeeCancelEdit')?.addEventListener('click',()=>{editingEmployeeId='';renderTeamView(view);});
    view.querySelectorAll('[data-employee-edit]').forEach(button=>button.addEventListener('click',()=>{editingEmployeeId=button.dataset.employeeEdit;renderTeamView(view);}));
  }

  async function saveEmployee(event) {
    event.preventDefault();if(!roleIsHr(profile)||loading)return;
    const form=event.currentTarget,personId=editingEmployeeId||null,salaryText=form.querySelector('#sbEmployeeSalary').value;
    const args={p_employee_id:personId,p_department_id:form.querySelector('#sbEmployeeDepartment').value||null,p_employee_code:form.querySelector('#sbEmployeeCode').value.trim(),p_full_name:form.querySelector('#sbEmployeeName').value.trim(),p_nickname:form.querySelector('#sbEmployeeNickname').value.trim()||null,p_age:form.querySelector('#sbEmployeeAge').value?Number(form.querySelector('#sbEmployeeAge').value):null,p_position:form.querySelector('#sbEmployeePosition').value.trim()||null,p_employee_type:form.querySelector('#sbEmployeeType').value,p_start_date:form.querySelector('#sbEmployeeStart').value||null,p_status:form.querySelector('#sbEmployeeStatus').value,p_monthly_salary:salaryText===''?null:Number(salaryText),p_work_start:form.querySelector('#sbEmployeeWorkStart').value||null,p_work_end:form.querySelector('#sbEmployeeWorkEnd').value||null,p_shift_name:form.querySelector('#sbEmployeeShiftName').value.trim()||null,p_work_mode:form.querySelector('#sbEmployeeWorkMode').value.trim()||'สำนักงาน'};
    setLoading(true);try{const {error}=await client.rpc('hr_save_employee',args);if(error)throw error;editingEmployeeId='';await reloadData();renderTeamView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',personId?'บันทึกข้อมูลพนักงานแล้ว':'เพิ่มพนักงานแล้ว','success');}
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
    view.innerHTML=`<section class="sb-card"><div class="sb-calendar-heading"><div><h2>${hr?'ตารางวันลาของบริษัท':'ตารางวันลาของแผนก'}</h2><p class="sb-subtle">${selected} · ${hr?'แสดงคำขอลาของบริษัท':'แสดงเฉพาะชื่อ ประเภท และสถานะของแผนก โดยไม่เปิดเผยเหตุผลส่วนตัว'} · ข้อมูลจาก Supabase</p></div><label for="sbCalendarMonth">เลือกเดือน<input class="sb-input" id="sbCalendarMonth" type="month" value="${esc(selected)}"></label>${hr?'<button type="button" class="sb-button secondary" id="sbCalendarExportPdf">ส่งออก PDF</button>':''}</div><div class="sb-calendar-scroll"><div class="sb-calendar-grid"><div class="sb-calendar-weekday">อา.</div><div class="sb-calendar-weekday">จ.</div><div class="sb-calendar-weekday">อ.</div><div class="sb-calendar-weekday">พ.</div><div class="sb-calendar-weekday">พฤ.</div><div class="sb-calendar-weekday">ศ.</div><div class="sb-calendar-weekday">ส.</div>${cells.join('')}</div></div><p class="sb-footer-note">สีเหลือง: รออนุมัติ · สีเขียว: อนุมัติ · สีแดง: ไม่อนุมัติ</p></section><section class="sb-card"><h2>รายการวันลาในเดือนนี้</h2>${hr?renderLeaveTable(monthRows,employees,true):`<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ช่วงวัน</th><th>สถานะ</th></tr></thead><tbody>${monthRows.map(row=>`<tr><td>${esc(row.employee_name)}</td><td>${esc(row.leave_type)}</td><td>${dateText(row.start_date)} – ${dateText(row.end_date)}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span></td></tr>`).join('')||'<tr><td colspan="4" class="sb-empty">ยังไม่มีรายการวันลาในเดือนนี้</td></tr>'}</tbody></table></div>`}</section>`;
    view.querySelector('#sbCalendarMonth').addEventListener('change',()=>renderCalendarView(view));view.querySelector('#sbCalendarExportPdf')?.addEventListener('click',()=>window.print());bindLeaveDecisions(view);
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
    const names=new Map(employees.map(person=>[person.id,person])),shiftNames=new Map(shifts.map(shift=>[shift.id,shift.name])),activeEmployees=employees.filter(person=>person.status==='active'),today=bangkokDate();
    if(activeShiftDepartmentId&&!departments.some(department=>department.id===activeShiftDepartmentId))activeShiftDepartmentId='';
    const visibleEmployees=activeEmployees.filter(person=>!activeShiftDepartmentId||person.department_id===activeShiftDepartmentId),departmentCards=departments.map(department=>`<button type="button" class="sb-department-card ${activeShiftDepartmentId===department.id?'active':''}" data-shift-department="${esc(department.id)}"><b>${esc(department.name)}</b><span>${activeEmployees.filter(person=>person.department_id===department.id).length} คน</span><small>ดูรายชื่อและกะ →</small></button>`).join('');
    const latestByEmployee=new Map();shiftAssignments.slice().sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from))).forEach(row=>{if(!latestByEmployee.has(row.employee_id))latestByEmployee.set(row.employee_id,row);});
    const shiftApprovals=companySettings?.settings?.shiftApprovals||{};
    const roster=visibleEmployees.map(person=>{const assignment=latestByEmployee.get(person.id),shift=assignment&&shifts.find(item=>item.id===assignment.shift_id),active=assignment&&assignment.effective_from<=today&&(!assignment.effective_to||assignment.effective_to>=today),approval=assignment&&shiftApprovals[assignment.id];return `<tr><td>${esc(person.employee_code)} · ${esc(person.full_name)}</td><td>${esc(person.position||'—')}</td><td>${shift?`${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))} · ${active?'มีผลอยู่':`${dateText(assignment.effective_from)} – ${dateText(assignment.effective_to)}`}`:'ยังไม่กำหนดกะ'}</td><td>${approval?`อนุมัติโดย ${esc(approval.supervisorName)} · HR ${esc(approval.hrName)}`:'รอลงชื่ออนุมัติ'}</td><td>${assignment?`<button type="button" class="sb-button secondary" data-shift-edit="${esc(person.id)}">แก้ไขกะ</button>`:'—'}</td></tr>`;}).join('');
    view.innerHTML=`<section class="sb-card sb-shift-departments"><div class="sb-card-heading"><div><h2>เลือกแผนก</h2><p>เลือกแผนกเพื่อดูรายชื่อพนักงานและกะทำงาน</p></div><button type="button" class="sb-button secondary" data-shift-department="">ทุกแผนก</button></div><div class="sb-department-grid">${departmentCards||'<p class="sb-empty">ยังไม่มีแผนกในระบบ</p>'}</div></section><section class="sb-card sb-wide"><div class="sb-card-heading"><div><h2>${esc(departments.find(item=>item.id===activeShiftDepartmentId)?.name||'พนักงานทุกแผนก')}</h2><p>รายชื่อพนักงานและกะที่มีผล</p></div></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ตำแหน่ง</th><th>กะทำงาน</th><th>การอนุมัติ</th><th></th></tr></thead><tbody>${roster||`<tr><td colspan="5" class="sb-empty">${activeEmployees.length?'ไม่พบพนักงานในแผนกนี้':'ยังไม่มีพนักงานที่ปฏิบัติงาน'}</td></tr>`}</tbody></table></div></section><div class="sb-grid"><section class="sb-card"><h2>เพิ่มกะทำงาน</h2><p>สร้างกะสำเร็จรูปที่เลือกใช้กับพนักงานได้</p><form id="sbShiftForm"><label for="sbShiftName">ชื่อกะ</label><input class="sb-input" id="sbShiftName" maxlength="80" required placeholder="เช่น กะเช้า / กะพิเศษ"><div class="sb-form-grid"><div><label for="sbShiftStart">เริ่มงาน</label><input class="sb-input" id="sbShiftStart" type="time" required value="09:00"></div><div><label for="sbShiftEnd">เลิกงาน</label><input class="sb-input" id="sbShiftEnd" type="time" required value="18:00"></div><div><label for="sbShiftGrace">ผ่อนผัน (นาที)</label><input class="sb-input" id="sbShiftGrace" type="number" min="0" max="240" value="0"></div></div><button class="sb-button" type="submit">บันทึกกะ</button></form></section><section class="sb-card"><h2>กำหนดกะให้พนักงาน</h2><form id="sbAssignmentForm"><input type="hidden" id="sbAssignmentId"><label for="sbAssignmentDepartment">แผนก</label><select class="sb-input" id="sbAssignmentDepartment"><option value="">ทุกแผนก</option>${departments.map(item=>`<option value="${esc(item.id)}" ${item.id===activeShiftDepartmentId?'selected':''}>${esc(item.name)}</option>`).join('')}</select><label for="sbAssignmentEmployee">พนักงาน</label><select class="sb-input" id="sbAssignmentEmployee" required>${visibleEmployees.map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select><label for="sbAssignmentShift">กะ</label><select class="sb-input" id="sbAssignmentShift" required>${shifts.filter(shift=>shift.active).map(shift=>`<option value="${esc(shift.id)}">${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))}</option>`).join('')}</select><div class="sb-form-grid"><div><label for="sbAssignmentFrom">เริ่มมีผล</label><input class="sb-input" id="sbAssignmentFrom" type="date" required value="${today}"></div><div><label for="sbAssignmentTo">สิ้นสุด (ถ้ามี)</label><input class="sb-input" id="sbAssignmentTo" type="date"></div></div><label for="sbShiftSupervisorApproval">ลงชื่อผู้บังคับบัญชา</label><input class="sb-input" id="sbShiftSupervisorApproval" maxlength="120" required placeholder="พิมพ์ชื่อ-นามสกุลเพื่อยืนยัน"><label for="sbShiftHRApproval">ลงชื่อ HR</label><input class="sb-input" id="sbShiftHRApproval" maxlength="120" required placeholder="พิมพ์ชื่อ-นามสกุลเพื่อยืนยัน"><button class="sb-button" type="submit">กำหนดกะและบันทึกอนุมัติ</button></form></section></div><section class="sb-card sb-wide"><h2>รายการกะ</h2>${shifts.map(shift=>`<p>${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))} · ${shift.active?'ใช้งาน':'ปิดใช้งาน'} ${shift.active?`<button class="sb-button danger" data-shift-disable="${esc(shift.id)}">ปิดกะ</button>`:''}</p>`).join('')||'<p class="sb-empty">ยังไม่มีกะ · เพิ่มกะใหม่ได้จากแบบฟอร์มด้านบน</p>'}</section>`;
    view.querySelectorAll('[data-shift-department]').forEach(button=>button.addEventListener('click',()=>{activeShiftDepartmentId=button.dataset.shiftDepartment||'';renderShiftsView(view);}));
    view.querySelector('#sbAssignmentDepartment').addEventListener('change',event=>{activeShiftDepartmentId=event.currentTarget.value;renderShiftsView(view);});
    view.querySelector('#sbShiftForm').addEventListener('submit',createShift);view.querySelector('#sbAssignmentForm').addEventListener('submit',assignShift);
    view.querySelectorAll('[data-shift-edit]').forEach(button=>button.addEventListener('click',()=>{const personId=button.dataset.shiftEdit,assignment=latestByEmployee.get(personId),form=view.querySelector('#sbAssignmentForm');if(!assignment)return;const approval=companySettings?.settings?.shiftApprovals?.[assignment.id]||{};form.querySelector('#sbAssignmentId').value=assignment.id;form.querySelector('#sbAssignmentEmployee').value=personId;form.querySelector('#sbAssignmentShift').value=assignment.shift_id;form.querySelector('#sbAssignmentFrom').value=assignment.effective_from;form.querySelector('#sbAssignmentTo').value=assignment.effective_to||'';form.querySelector('#sbShiftSupervisorApproval').value=approval.supervisorName||'';form.querySelector('#sbShiftHRApproval').value=approval.hrName||'';form.querySelector('button[type="submit"]').textContent='บันทึกการแก้ไข';form.scrollIntoView({behavior:'smooth',block:'center'});}));
    view.querySelectorAll('[data-shift-disable]').forEach(button=>button.addEventListener('click',()=>disableShift(button.dataset.shiftDisable)));
  }

  async function createShift(event) {
    event.preventDefault();const form=event.currentTarget,name=form.querySelector('#sbShiftName').value.trim(),start=form.querySelector('#sbShiftStart').value,end=form.querySelector('#sbShiftEnd').value,grace=Number(form.querySelector('#sbShiftGrace').value)||0;
    if(end===start){showMessage('#sbGlobalMessage','เวลาเริ่มและเลิกงานต้องไม่เป็นเวลาเดียวกัน','error');return;}
    setLoading(true);try{const {error}=await client.from('shifts').insert({company_id:profile.company_id,name,work_start:start,work_end:end,late_grace_minutes:grace});if(error)throw error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกกะแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  async function assignShift(event) {
    event.preventDefault();const form=event.currentTarget,assignmentId=form.querySelector('#sbAssignmentId').value,employeeId=form.querySelector('#sbAssignmentEmployee').value,shiftId=form.querySelector('#sbAssignmentShift').value,start=form.querySelector('#sbAssignmentFrom').value,end=form.querySelector('#sbAssignmentTo').value||null,supervisorName=form.querySelector('#sbShiftSupervisorApproval').value.trim(),hrName=form.querySelector('#sbShiftHRApproval').value.trim();
    if(!supervisorName||!hrName){showMessage('#sbGlobalMessage','กรุณาระบุชื่อผู้บังคับบัญชาและ HR เพื่ออนุมัติกะ','error');return;}
    if(!settingsAvailable){showMessage('#sbGlobalMessage','ไม่สามารถบันทึกการอนุมัติกะได้ กรุณาตรวจสอบตารางตั้งค่าบริษัท','error');return;}
    if(end&&end<start){showMessage('#sbGlobalMessage','วันที่สิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม','error');return;}
    const overlaps=shiftAssignments.some(row=>row.id!==assignmentId&&row.employee_id===employeeId&&row.effective_from<=(end||'9999-12-31')&&(row.effective_to||'9999-12-31')>=start);
    if(overlaps){showMessage('#sbGlobalMessage','ช่วงวันที่นี้ทับซ้อนกับกะที่กำหนดไว้แล้ว','error');return;}
    setLoading(true);try{const values={company_id:profile.company_id,employee_id:employeeId,shift_id:shiftId,effective_from:start,effective_to:end};let savedId=assignmentId;if(assignmentId){const result=await client.from('employee_shifts').update(values).eq('id',assignmentId);if(result.error)throw result.error;}else{const result=await client.from('employee_shifts').insert(values).select('id').single();if(result.error)throw result.error;savedId=result.data.id;}const settings={...(companySettings?.settings||{}),shiftApprovals:{...(companySettings?.settings?.shiftApprovals||{}),[savedId]:{supervisorName,hrName,approvedAt:new Date().toISOString()}}};const settingsResult=await client.from('company_settings').upsert({company_id:profile.company_id,settings,annual_leave_quota:companySettings?.annual_leave_quota??6},{onConflict:'company_id'});if(settingsResult.error)throw settingsResult.error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',assignmentId?'แก้ไขกะและบันทึกการอนุมัติแล้ว':'กำหนดกะและบันทึกการอนุมัติแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  async function disableShift(id) {
    if(!window.confirm('ปิดกะนี้หรือไม่?'))return;setLoading(true);try{const {error}=await client.from('shifts').update({active:false}).eq('id',id);if(error)throw error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ปิดกะแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderSettingsView(view) {
    if(!settingsAvailable){view.innerHTML='<section class="sb-card"><h2>ตั้งค่าระบบ</h2><div class="sb-status error">ตารางตั้งค่าบริษัทไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const settings=companySettings?.settings||{};
    view.innerHTML=`<section class="sb-card"><h2>ตั้งค่าการทำงาน</h2><form id="sbSettingsForm"><div class="sb-form-grid"><div><label for="sbWorkStart">เวลาเริ่มมาตรฐาน</label><input class="sb-input" id="sbWorkStart" type="time" value="${esc(settings.workStart||'09:00')}" required></div><div><label for="sbWorkEnd">เวลาเลิกมาตรฐาน</label><input class="sb-input" id="sbWorkEnd" type="time" value="${esc(settings.workEnd||'18:00')}" required></div><div><label for="sbLateGrace">ผ่อนผัน (นาที)</label><input class="sb-input" id="sbLateGrace" type="number" min="0" max="240" value="${Number(settings.lateGrace)||0}"></div><div><label for="sbLeaveQuota">โควตาพักร้อน (วัน)</label><input class="sb-input" id="sbLeaveQuota" type="number" min="0" max="365" step="0.5" value="${companySettings?.annual_leave_quota??6}"></div></div><div id="sbSettingsMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">บันทึกการตั้งค่า</button></form></section>`;
    view.querySelector('#sbSettingsForm').addEventListener('submit',saveSettings);
  }

  async function saveSettings(event) {
    event.preventDefault();const form=event.currentTarget,start=form.querySelector('#sbWorkStart').value,end=form.querySelector('#sbWorkEnd').value,quota=Number(form.querySelector('#sbLeaveQuota').value),grace=Number(form.querySelector('#sbLateGrace').value);
    if(end<=start||quota<0||quota>365||grace<0||grace>240){showMessage('#sbSettingsMessage','กรุณาตรวจสอบช่วงเวลาและค่าที่ตั้ง','error');return;}
    setLoading(true);try{const {error}=await client.from('company_settings').upsert({company_id:profile.company_id,settings:{...(companySettings?.settings||{}),workStart:start,workEnd:end,lateGrace:grace},annual_leave_quota:quota},{onConflict:'company_id'});if(error)throw error;await reloadData();renderSettingsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกการตั้งค่าแล้ว','success');}catch(error){showMessage('#sbSettingsMessage',errorText(error),'error');}finally{setLoading(false);}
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
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>พนักงาน</th><th>เข้า</th><th>ออก</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${dateText(row.work_date)}</td><td>${esc(names.get(row.employee_id)?.full_name||'พนักงาน')}</td><td>${timeText(row.clock_in_at)}</td><td>${timeText(row.clock_out_at)}</td></tr>`).join('')||'<tr><td colspan="5" class="sb-empty">ยังไม่มีรายการลงเวลา</td></tr>'}</tbody></table></div>`;
  }

  function renderLeaveTable(rows, people, canReview) {
    const names=new Map(people.map(person=>[person.id,person]));
    const canCancel=!canReview&&!roleIsHr(profile),showActions=canReview||canCancel;
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ช่วงวัน / เหตุผล</th><th>สถานะ</th>${showActions?'<th>ดำเนินการ</th>':''}</tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(names.get(row.employee_id)?.full_name||'ฉัน')}</td><td>${esc(row.leave_type)}</td><td>${dateText(row.start_date)} – ${dateText(row.end_date)}${row.reason?`<details class="sb-request-details"><summary>ดูเหตุผลก่อนพิจารณา</summary><p>${esc(row.reason)}</p></details>`:`<small class="sb-subtle"><br>ไม่ได้ระบุเหตุผล</small>`}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span>${row.decision_note?`<div class="sb-rejection-reason"><b>เหตุผลที่ไม่อนุมัติ</b><p>${esc(row.decision_note)}</p></div>`:''}</td>${showActions?`<td>${canReview&&row.status==='pending'?`<button class="sb-button" data-leave-approve="${esc(row.id)}">อนุมัติ</button> <button class="sb-button danger" data-leave-reject="${esc(row.id)}">ไม่อนุมัติ</button>`:canCancel&&row.status==='pending'?`<button class="sb-button danger" data-leave-cancel="${esc(row.id)}">ยกเลิก</button>`:'—'}</td>`:''}</tr>`).join('')||`<tr><td colspan="${showActions?5:4}" class="sb-empty">ยังไม่มีคำขอลา</td></tr>`}</tbody></table></div>`;
  }

  async function punch(action) {
    if(loading)return; setLoading(true);
    try { const {error}=await client.rpc('employee_clock',{action}); if(error)throw error; await reloadData(); shell(); showMessage('#sbGlobalMessage',action==='clock_in'?'ลงเวลาเข้าเรียบร้อย':'ลงเวลาออกเรียบร้อย','success'); }
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');} finally{setLoading(false);}
  }

  async function submitLeave(event) {
    event.preventDefault(); const form=event.currentTarget, start=form.querySelector('#sbLeaveStart').value,end=form.querySelector('#sbLeaveEnd').value;
    if(!employee?.id){showMessage('#sbLeaveMessage','ไม่พบข้อมูลพนักงานที่เชื่อมกับบัญชี','error');return;}
    if(end<start){showMessage('#sbLeaveMessage','วันสิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม','error');return;}
    setLoading(true);
    try {
      const {data,error}=await client.from('leave_requests').insert({company_id:profile.company_id,employee_id:employee.id,leave_type:form.querySelector('#sbLeaveType').value,start_date:start,end_date:end,reason:form.querySelector('#sbLeaveReason').value.trim()||null,status:'pending'}).select('id').single();
      if(error)throw error;
      void sendRequestPush('leave_requests','created',data?.id);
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
        void sendRequestPush('leave_requests','reviewed',id);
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

  async function signOut() { const pendingPush=pushSdkPromise; pushSdkPromise=null; await client.auth.signOut(); session=null;profile=null;employee=null;attendance=[];leaves=[];employees=[];activeView='home';renderLogin(); if(pendingPush)void pendingPush.then(OneSignal=>OneSignal?.logout()).catch(()=>{}); }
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
