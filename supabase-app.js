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
  let client, session, profile, employee, activeView='home', loading=false, activeShiftDepartmentId='', headerClockTimer, pushSdkPromise=null, leaveRequestChannel=null, liveNoticeTimer=null;
  const connectedCalendarState={};
  let employees=[], attendance=[], leaves=[], teamLeaveCalendar=[], departments=[], approvalRequests=[], announcements=[], shifts=[], shiftAssignments=[], payrollRecords=[], compensation=[], companySettings=null;
  let approvalsAvailable=false, announcementsAvailable=false, payrollAvailable=false, settingsAvailable=false, employeeExtrasAvailable=false, editingAnnouncementId='', editingEmployeeId='';
  const approvalLabels={ot:'ทำงานล่วงเวลา (OT)',ot_workday:'ขอโอทีวันทำงาน',ot_holiday:'ขอโอทีวันหยุด',holiday_work:'ขอทำงานวันหยุด',outside_work:'ขออนุมัติทำงานนอกสถานที่',time_certification:'ขอรับรองสถานที่และเวลาทำงานนอกสถานที่',expense_transport:'เบิกค่ารถหรือค่าพาหนะ',expense_meal:'เบิกค่าอาหารและเครื่องดื่ม',expense_entertain:'เบิกค่า Entertain',expense_event:'เบิกค่า Event',expense_other:'เบิกค่าใช้จ่ายอื่น ๆ',time_adjust:'ปรับปรุงเวลาเข้า–ออก',shift_change:'ขอเปลี่ยนกะ',offday_change:'ขอสลับวันหยุด',document:'ขอเอกสารบริษัท',special_earning:'ขอเงินได้พิเศษหรือรางวัล',profile_change:'ขอแก้ไขข้อมูลส่วนตัว'};
  const documentTypes=['หนังสือรับรองการทำงาน','หนังสือรับรองเงินเดือน','สำเนาสัญญาจ้าง','แบบฟอร์มลาออก (กรอกวันทำงานวันสุดท้ายในรายละเอียด)','เอกสารรับรองการทำงานนอกสถานที่/ออกกอง','เอกสารอื่น ๆ'];
  const documentTypeLabels={'แบบฟอร์มลาออก (กรอกวันทำงานวันสุดท้ายในรายละเอียด)':'เอกสารลาออก (ยื่นต่อ HR)'};
  const approvalFieldLabels={date:'วันที่',startTime:'เวลาเริ่ม',endTime:'เวลาสิ้นสุด',workLocation:'สถานที่ทำงาน',workStartTime:'เวลาเริ่มงาน',workEndTime:'เวลาเลิกงาน',workAssignment:'งานหรือภารกิจ',amount:'จำนวนเงิน',expenseDescription:'รายละเอียดค่าใช้จ่าย',requestedCheckIn:'เวลาเข้าใหม่',requestedCheckOut:'เวลาออกใหม่',effectiveMonth:'เดือนที่เริ่มมีผล',requestedShift:'กะที่ขอ',offDate:'วันหยุดเดิม',workDate:'วันที่หยุดแทน',offDayOne:'วันหยุดวันแรก',offDayTwo:'วันหยุดวันที่สอง',documentType:'ประเภทเอกสาร',documentCopies:'จำนวนชุด',neededBy:'วันที่ต้องการ',earningType:'ประเภทรายได้',earningBase:'ฐานคำนวณ',earningRate:'อัตรา (%)',calculatedAmount:'ยอดคำนวณ',field:'ข้อมูลที่ต้องการแก้ไข',value:'ข้อมูลใหม่'};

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
    root.innerHTML=`<div class="sb-shell"><section class="sb-card sb-entry"><div class="sb-brand"><div class="sb-mark company-logo-mark"><img src="assets/company-logo.png" alt="โลโก้บริษัท"></div><div><h1>WorkTime</h1><p>Vandee Online · ระบบลงเวลาพนักงาน</p></div></div><h2>เลือกทางเข้าใช้งาน</h2><p class="sb-subtle">เลือกโหมดที่ต้องการ ระบบจริงและระบบทดลองใช้ข้อมูลคนละชุด</p><div id="sbEntryMessage" class="sb-status error" ${message?'':'hidden'}>${esc(message)}</div><div class="sb-entry-grid"><button class="sb-entry-choice" id="sbRealEntry" type="button"><span class="sb-entry-tag">ระบบจริง</span><b>เข้าสู่ระบบบริษัท</b><span>ใช้บัญชีอีเมลและรหัสผ่านที่บริษัทลงทะเบียน ข้อมูลจะบันทึกกับ Supabase</span><span class="sb-entry-action">ไปที่ระบบจริง <span aria-hidden="true">→</span></span></button><button class="sb-entry-choice demo" id="sbDemoBtn" type="button"><span class="sb-entry-tag">ระบบทดลอง</span><b>ทดลองใช้ข้อมูลตัวอย่าง</b><span>เลือกบัญชีสาธิตเพื่อดูหน้าจอตามบทบาท ข้อมูลทดลองอยู่ในเบราว์เซอร์นี้</span><span class="sb-entry-action">ไปที่ระบบทดลอง <span aria-hidden="true">→</span></span></button></div><p class="sb-footer-note">ระบบทดลองและระบบจริงแยกข้อมูลออกจากกัน ความสามารถบางส่วนยังอยู่ระหว่างทำให้เท่ากัน</p></section></div>`;
    root.querySelector('#sbRealEntry').addEventListener('click',()=>renderRealLogin());
    root.querySelector('#sbDemoBtn').addEventListener('click',enterDemo);
  }

  function renderRealLogin(message='') {
    root.innerHTML = `<div class="sb-shell"><section class="sb-card sb-login"><div class="sb-brand"><div class="sb-mark company-logo-mark"><img src="assets/company-logo.png" alt="โลโก้บริษัท"></div><div><h1>WorkTime</h1><p>Vandee Online · ระบบจริง</p></div></div><h2>เข้าสู่ระบบบริษัท</h2><p class="sb-subtle">ใช้บัญชีที่บริษัทลงทะเบียนไว้กับระบบ</p><div id="sbLoginMessage" class="sb-status error" ${message?'':'hidden'}>${esc(message)}</div><form id="sbLoginForm"><label for="sbEmail">อีเมล</label><input class="sb-input" id="sbEmail" type="email" autocomplete="username" required><label for="sbPassword">รหัสผ่าน</label><input class="sb-input" id="sbPassword" type="password" autocomplete="current-password" required><button class="sb-button" style="width:100%;margin-top:18px" type="submit">เข้าสู่ระบบ</button></form><button class="sb-button secondary" id="sbBackToEntry" style="width:100%;margin-top:10px" type="button">กลับไปเลือกทางเข้า</button></section></div>`;
    root.querySelector('#sbLoginForm').addEventListener('submit', signIn);
    root.querySelector('#sbBackToEntry').addEventListener('click',renderLogin);
  }

  function enterDemo() {
    const demoLogin=document.getElementById('demoLogin'),appShell=document.getElementById('appShell');
    document.body.classList.remove('supabase-mode');
    document.body.classList.add('demo-mode');
    root.hidden=true; appShell.hidden=true; demoLogin.hidden=false;
    window.refreshWorkTimeDemoLogin?.();
    bindDemoLoginFallback(demoLogin);
    if(!demoLogin.querySelector('#returnToEntry')) {
      const button=document.createElement('button');
      button.type='button'; button.id='returnToEntry'; button.className='button ghost';
      button.textContent='กลับไปเลือกทางเข้า';
      button.addEventListener('click',()=>{document.body.classList.remove('demo-mode');document.body.classList.add('supabase-mode');demoLogin.hidden=true;appShell.hidden=true;root.hidden=false;renderLogin();});
      const form=demoLogin.querySelector('#demoLoginForm');
      form.insertBefore(button,form.querySelector('button[type="submit"]'));
    }
  }

  function bindDemoLoginFallback(demoLogin) {
    const departmentSelect=demoLogin.querySelector('#demoLoginDepartment');
    const employeeSelect=demoLogin.querySelector('#demoLoginEmployee');
    const form=demoLogin.querySelector('#demoLoginForm');
    if(!departmentSelect||!employeeSelect||!form)return;

    const loadEmployees=()=>{
      try {
        const data=JSON.parse(localStorage.getItem('worktime_employees_v1')||'[]');
        return Array.isArray(data)?data.filter(person=>person&&person.id&&person.name&&person.status==='active'):[];
      } catch { return []; }
    };
    const normalize=value=>{
      const text=String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ');
      return /^(hr|ฝ่าย\s*hr|ทรัพยากรบุคคล|ฝ่ายทรัพยากรบุคคล)$/i.test(text)?'HR':text;
    };
    const syncEmployees=()=>{
      const department=normalize(departmentSelect.value),selected=employeeSelect.value;
      const employees=loadEmployees();
      const people=department==='HR'
        ? [employees.find(person=>person.id==='demo-hr-account')||{id:'demo-hr-account',name:'ศิริพร พรหมดี',department:'HR',status:'active'}]
        : employees.filter(person=>normalize(person.department)===department);
      employeeSelect.replaceChildren(new Option(department?(people.length?'เลือกชื่อ':'ไม่พบบัญชีในแผนกนี้'):'เลือกแผนกก่อน',''));
      people.forEach(person=>employeeSelect.add(new Option(`${person.name} · ${person.id==='demo-hr-account'?'บัญชี HR':'พนักงาน '+department}`,person.id)));
      employeeSelect.disabled=!department||people.length===0;
      if(people.some(person=>person.id===selected))employeeSelect.value=selected;
    };
    if(!departmentSelect.dataset.demoLoginFallbackBound){
      departmentSelect.addEventListener('change',syncEmployees);
      departmentSelect.addEventListener('input',syncEmployees);
      departmentSelect.dataset.demoLoginFallbackBound='true';
    }
    syncEmployees();
    if(!form.dataset.demoLoginFallbackBound){
      form.addEventListener('submit',event=>{
        event.preventDefault();
        event.stopImmediatePropagation();
        const id=employeeSelect.value;
        if(!id){syncEmployees();employeeSelect.focus();return;}
        if(typeof window.startWorkTimeDemoSession==='function')window.startWorkTimeDemoSession(id);
      },true);
      form.dataset.demoLoginFallbackBound='true';
    }
  }

  function shell() {
    const hr = roleIsHr(profile);
    const items = hr
      ? [['profile','♙','โปรไฟล์ของฉัน'],['home','▦','ภาพรวม'],['attendance','◷','ลงเวลาเข้า–ออก'],['team','♙','จัดการพนักงาน'],['shifts','◷','จัดการกะ'],['discipline','▤','หนังสือเตือนและการลงโทษ'],['calendar','▦','ตารางวันหยุดพนักงาน'],['leave','▣','คำขอลา'],['requests','▧','คำขออื่น ๆ'],['documents','▧','คำขอเอกสาร'],['history','▤','ประวัติการลงเวลา'],['reports','▧','รายงาน'],['payroll','฿','สลิปและเงินเดือน'],['announcements','▣','จัดการประกาศ'],['settings','⚙','ตั้งค่าระบบ']]
      : [['profile','♙','โปรไฟล์ของฉัน'],['home','⌂','หน้าแรกของฉัน'],['history','▤','ประวัติของฉัน'],['leave','▣','คำขอลา'],['calendar','▦','ตารางวันหยุดแผนก'],['requests','▧','คำขออนุมัติ'],['documents','▧','คำขอเอกสาร'],['announcements','▣','ประกาศข่าวสาร'],['payroll','฿','สลิปเงินเดือน']];
    const labels = Object.fromEntries(items.map(([key,,label])=>[key,label]));
    const activeLabel = labels[activeView] || (hr?'ภาพรวม':'หน้าแรกของฉัน');
    const now = new Date();
    const dateLabel = new Intl.DateTimeFormat('th-TH',{dateStyle:'full',timeZone:'Asia/Bangkok'}).format(now);
    const timeLabel = new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Bangkok'}).format(now);
    root.innerHTML = `<div class="sb-workspace"><aside class="sb-sidebar"><a class="sb-side-brand" href="#" aria-label="WorkTime หน้าหลัก"><span class="sb-mark company-logo-mark"><img src="assets/company-logo.png" alt="โลโก้บริษัท"></span><span><b>WorkTime</b><small>ระบบลงเวลาพนักงาน</small><small>บริษัท วันดี ออนไลน์ จำกัด</small></span></a><div class="sb-side-caption">เมนูหลัก</div><nav class="sb-nav" aria-label="เมนูหลัก">${items.map(([key,icon,label])=>`<button type="button" data-view="${key}" class="${activeView===key?'active':''}"><span aria-hidden="true">${icon}</span>${label}</button>`).join('')}</nav><div class="sb-sidebar-foot"><span>ข้อมูลบริษัท</span><p>ข้อมูลบันทึกผ่านระบบ Supabase</p></div></aside><main class="sb-main"><header class="sb-topbar"><div><div class="sb-breadcrumb">ระบบจัดการ <span>/</span> <b>${activeLabel}</b></div><div class="sb-top-title">${activeView==='home'&&hr?'ภาพรวมการลงเวลา':activeLabel}</div></div><div class="sb-topbar-right"><div class="sb-live-clock"><span class="sb-live-dot"></span><span id="sbClockDate">${dateLabel}</span><b id="sbClockTime">${timeLabel}</b></div><span class="sb-user">${esc(profile.full_name)}</span><button class="sb-button secondary" id="sbSignOut">ออกจากระบบ</button></div></header><div class="sb-content"><div id="sbGlobalMessage" class="sb-status" hidden></div><section id="sbView" aria-live="polite"></section><p class="sb-footer-note">ข้อมูลในหน้านี้อ่านและบันทึกกับ Supabase โดยตรง</p></div><div id="sbLiveNotice" class="sb-live-notice" role="status" aria-live="assertive" hidden></div></main></div>`;
    clearInterval(headerClockTimer);
    headerClockTimer=setInterval(()=>{const date=document.getElementById('sbClockDate'),time=document.getElementById('sbClockTime'),current=new Date();if(date)date.textContent=new Intl.DateTimeFormat('th-TH',{dateStyle:'full',timeZone:'Asia/Bangkok'}).format(current);if(time)time.textContent=new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Bangkok'}).format(current);},1000);
    root.querySelector('#sbSignOut').addEventListener('click', signOut);
    root.querySelector('.sb-content')?.insertAdjacentHTML('afterbegin',`<section class="sb-push-panel"><div><b>การแจ้งเตือนบนมือถือ</b><p id="sbPushStatus">${cfg?.oneSignalAppId?'กำลังเตรียมการแจ้งเตือน…':'รอผู้ดูแลตั้งค่า OneSignal ก่อนเปิดใช้'}</p></div><button class="sb-button" id="sbEnablePush" type="button" disabled>เปิดรับการแจ้งเตือน</button></section>`);
    root.querySelector('#sbEnablePush')?.addEventListener('click', enablePushNotifications);
    root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { activeView=button.dataset.view; shell(); }));
    renderView();
    if (hr) startLeaveRequestRealtime(); else stopLeaveRequestRealtime();
  }

  function showLiveNotice(message) {
    const notice=root.querySelector('#sbLiveNotice');
    if(!notice)return;
    notice.textContent=message;
    notice.hidden=false;
    notice.classList.remove('is-visible');
    requestAnimationFrame(()=>notice.classList.add('is-visible'));
    clearTimeout(liveNoticeTimer);
    liveNoticeTimer=setTimeout(()=>{notice.classList.remove('is-visible');setTimeout(()=>{if(notice&&!notice.classList.contains('is-visible'))notice.hidden=true;},220);},9000);
  }

  function stopLeaveRequestRealtime() {
    if(!leaveRequestChannel||!client)return;
    const channel=leaveRequestChannel;
    leaveRequestChannel=null;
    void client.removeChannel(channel);
  }

  function startLeaveRequestRealtime() {
    if(!client||!profile?.company_id||!roleIsHr(profile)||leaveRequestChannel)return;
    leaveRequestChannel=client.channel(`hr-leave-requests-${profile.company_id}`)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'leave_requests',filter:`company_id=eq.${profile.company_id}`},async payload=>{
        const row=payload.new;
        if(!row?.id||row.status!=='pending')return;
        const person=employees.find(item=>item.id===row.employee_id);
        showLiveNotice(`มีคำขอลาใหม่${person?.full_name?`จาก ${person.full_name}`:''} · ${row.leave_type||'คำขอลา'}`);
        try {
          await reloadData();
          if(activeView==='leave'||activeView==='home')renderView();
        } catch(error) { console.warn('Could not refresh leave requests after realtime event',error); }
      })
      .subscribe(status=>{
        if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('HR leave request live updates are unavailable:',status);
      });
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
    status.textContent=subscribed?'เปิดรับการแจ้งเตือนบนอุปกรณ์นี้แล้ว แม้ปิด WorkTime อยู่':'กดปุ่มเพื่ออนุญาตรับแจ้งเตือนคำขอและผลการพิจารณา';
    button.textContent=subscribed?'เปิดรับแล้ว':'เปิดรับการแจ้งเตือน';
  }

  async function sendRequestPush(table,event,requestId) {
    if(!cfg?.oneSignalAppId||!requestId)return;
    try {
      const {error}=await client.functions.invoke('notify-worktime-request',{body:{table,event,requestId}});
      if(error)console.warn('Notification delivery was not completed',error);
    } catch(error) { console.warn('Notification delivery was not completed',error); }
  }

  async function loadAllRows(makeQuery) {
    const data=[];
    for(let offset=0;;offset+=1000){
      const result=await makeQuery().range(offset,offset+999);
      if(result.error)return {error:result.error};
      data.push(...(result.data||[]));
      if((result.data||[]).length<1000)return {data};
    }
  }
  async function reloadData() {
    const today=bangkokDate();
    const queries=[
      loadEmployeeRows(),
      client.from('attendance').select('id,employee_id,work_date,clock_in_at,clock_out_at,source').gte('work_date',new Date(Date.now()-35*86400000).toISOString().slice(0,10)).order('work_date',{ascending:false}),
      client.from('attendance').select('id,employee_id,work_date,clock_in_at,clock_out_at,source').is('clock_out_at',null),
      loadAllRows(()=>client.from('leave_requests').select('id,company_id,employee_id,leave_type,start_date,end_date,duration_part,reason,status,decided_by,decided_at,decision_note,created_at,updated_at').order('created_at',{ascending:false}).order('id')),
      client.from('departments').select('id,name').order('name'),
      loadAllRows(()=>client.from('approval_requests').select('id,company_id,employee_id,request_type,fields,details,attachments,status,reviewed_by,reviewed_at,review_reason,result_attachments,document_completed_at,document_completed_by,created_at,updated_at').order('created_at',{ascending:false}).order('id')),
      client.from('announcements').select('id,company_id,title,content,image_url,related_start,related_end,related_start_time,related_end_time,display_start,display_end,status,attachments,created_by,updated_by,created_at,updated_at').order('display_start',{ascending:false}).limit(200),
      client.from('shifts').select('id,company_id,name,work_start,work_end,late_grace_minutes,active').order('name'),
      client.from('employee_shifts').select('id,company_id,employee_id,shift_id,effective_from,effective_to').order('effective_from',{ascending:false}),
      client.from('payroll_records').select('*').order('pay_period',{ascending:false}).limit(500),
      client.from('employee_compensation').select('*'),
      client.from('company_settings').select('company_id,settings,annual_leave_quota').maybeSingle(),
      client.rpc('employee_leave_calendar'),
      loadAllRows(()=>client.from('leave_entitlements').select('id,employee_id,leave_year,leave_type,total_days').order('id')),
      roleIsHr(profile)?client.from('disciplinary_records').select('id,employee_id,incident_date,record_type,subject,details,action_taken,form_data,status').order('incident_date',{ascending:false}):Promise.resolve({data:[]}),
      loadAllRows(()=>client.from('approval_requests').select('id,employee_id,request_type,fields,status,reviewed_at,created_at').in('request_type',['shift_change','offday_change']).in('status',['pending','approved']).order('id'))
    ];
    const results=await Promise.all(queries);
    leaveEntitlements=results[13].error?[]:results[13].data||[];disciplineAvailable=!results[14].error;disciplineRows=results[14].data||[];scheduleRequests=results[15].data||[];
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
    if(activeView==='profile') { renderProfileView(view); return; }
    if(activeView==='attendance'&&roleIsHr(profile)) { renderHrAttendanceView(view); return; }
    if(activeView==='requests') { renderApprovalsView(view,roleIsHr(profile)?'other':'all'); return; }
    if(activeView==='documents') { renderApprovalsView(view,'document'); return; }
    if(activeView==='announcements') { renderAnnouncementsView(view); return; }
    if(activeView==='history') { renderHistoryView(view); return; }
    if(activeView==='calendar') { renderCalendarView(view); return; }
    if(activeView==='payroll') { renderPayrollView(view); return; }
    if(activeView==='discipline'&&roleIsHr(profile)){renderConnectedDiscipline(view);return;}
    if(activeView==='shifts'&&roleIsHr(profile)) { renderShiftsView(view); return; }
    if(activeView==='settings'&&roleIsHr(profile)) { renderSettingsView(view); return; }
    if(activeView==='reports'&&roleIsHr(profile)) { renderReportsView(view); return; }
    if(activeView==='team' && roleIsHr(profile)) { renderTeamView(view); return; }
    renderHomeView(view);
  }

  function renderProfileView(view) {
    if(roleIsHr(profile)){
      view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">ข้อมูลบัญชีที่เข้าสู่ระบบ</div><h1>โปรไฟล์ของฉัน</h1><p>ข้อมูลบัญชี HR ที่ใช้เข้าสู่ระบบ WorkTime</p></div><div class="sb-leave-heading-mark" aria-hidden="true">♙</div></section><section class="sb-card"><h2>ข้อมูลบัญชี</h2><dl class="sb-profile-grid"><div><dt>ชื่อที่แสดง</dt><dd>${esc(profile.full_name||'ไม่มีข้อมูล')}</dd></div><div><dt>ชื่อเล่น</dt><dd>${esc(employee?.nickname||'ไม่มีข้อมูล')}</dd></div><div><dt>อีเมล</dt><dd>${esc(session?.email||'ไม่มีข้อมูล')}</dd></div><div><dt>เบอร์โทรศัพท์</dt><dd>${esc(employee?.phone||'ไม่มีข้อมูล')}</dd></div><div><dt>เบอร์โทรฉุกเฉิน</dt><dd>${esc(employee?.emergency_phone||'ไม่มีข้อมูล')}</dd></div><div><dt>บทบาท</dt><dd>${profile.app_role==='admin'?'ผู้ดูแลระบบ':'HR'}</dd></div><div><dt>บริษัท</dt><dd>Vandee Online</dd></div><div><dt>สถานะบัญชี</dt><dd>${profile.active?'เปิดใช้งาน':'ปิดใช้งาน'}</dd></div></dl>${employee?'<p class="sb-subtle">บัญชีนี้เชื่อมกับระเบียนพนักงานในระบบ</p>':'<p class="sb-subtle">บัญชีนี้ยังไม่มีระเบียนพนักงานที่เชื่อมไว้ ใช้สำหรับงาน HR</p>'}</section><section class="sb-card"><h2>ข้อมูลการจ้าง</h2><dl class="sb-profile-grid"><div><dt>รหัสพนักงาน</dt><dd>${esc(employee?.employee_code||'ไม่มีข้อมูล')}</dd></div><div><dt>แผนก</dt><dd>${esc(employee?.department_name||'ไม่มีข้อมูล')}</dd></div><div><dt>ตำแหน่ง</dt><dd>${esc(employee?.position||'ไม่มีข้อมูล')}</dd></div><div><dt>ประเภทการจ้าง</dt><dd>${esc(({permanent:'พนักงานประจำ',part_time:'พนักงานพาร์ทไทม์',intern:'นักศึกษาฝึกงาน',contractor:'สัญญาจ้าง'})[employee?.employee_type]||employee?.employee_type||'ไม่มีข้อมูล')}</dd></div><div><dt>วันเริ่มงาน</dt><dd>${employee?.start_date?dateText(employee.start_date):'ไม่มีข้อมูล'}</dd></div><div><dt>สถานะการทำงาน</dt><dd>${employee?.status==='active'?'ปฏิบัติงาน':employee?.status==='inactive'?'ไม่ปฏิบัติงาน':'ไม่มีข้อมูล'}</dd></div><div><dt>รูปแบบงาน</dt><dd>${esc(employee?.work_mode||'ไม่มีข้อมูล')}</dd></div></dl></section>`;
      return;
    }
    if(!employee){view.innerHTML='<section class="sb-card"><h1>โปรไฟล์ของฉัน</h1><div class="sb-status error">ไม่พบระเบียนพนักงานที่เชื่อมกับบัญชีนี้</div></section>';return;}
    const days=employee.start_date?Math.max(0,Math.floor((new Date(`${bangkokDate()}T12:00:00+07:00`)-new Date(`${employee.start_date}T12:00:00+07:00`))/86400000)):null;
    const years=days==null?null:`${Math.floor(days/365)} ปี ${Math.floor((days%365)/30)} เดือน`;
    const grouped=new Map();for(const row of leaves){const item=grouped.get(row.leave_type)||{total:0,pending:0,approved:0,used:0};item.total++;if(row.status==='pending')item.pending++;if(row.status==='approved'){item.approved++;item.used+=Math.max(1,Math.floor((new Date(`${row.end_date}T12:00:00+07:00`)-new Date(`${row.start_date}T12:00:00+07:00`))/86400000)+1);}grouped.set(row.leave_type,item);}
    const salary=employee.monthly_salary==null?'ไม่มีข้อมูลเงินเดือนในระบบ':currency(employee.monthly_salary);
    view.innerHTML=`<div class="sb-profile"><header class="sb-profile-heading"><div><div class="sb-eyebrow">ข้อมูลบัญชีที่เข้าสู่ระบบ</div><h1>โปรไฟล์ของฉัน</h1><p>ข้อมูลจากระเบียนพนักงานและบัญชีของคุณ</p></div></header><section class="sb-card"><h2>ข้อมูลส่วนตัว</h2><dl class="sb-profile-grid"><div><dt>ชื่อและนามสกุล</dt><dd>${esc(employee.full_name||profile.full_name||'ไม่มีข้อมูล')}</dd></div><div><dt>ชื่อเล่น</dt><dd>${esc(employee.nickname||'ไม่มีข้อมูล')}</dd></div><div><dt>อีเมล</dt><dd>${esc(session?.email||'ไม่มีข้อมูล')}</dd></div><div><dt>เบอร์โทรศัพท์</dt><dd>${esc(employee.phone||'ไม่มีข้อมูล')}</dd></div><div><dt>เบอร์โทรฉุกเฉิน</dt><dd>${esc(employee.emergency_phone||'ไม่มีข้อมูล')}</dd></div></dl></section><section class="sb-card"><h2>ข้อมูลการจ้างงาน</h2><dl class="sb-profile-grid"><div><dt>ตำแหน่ง</dt><dd>${esc(employee.position||'ไม่มีข้อมูล')}</dd></div><div><dt>ประเภทพนักงาน</dt><dd>${esc(({permanent:'ประจำ',part_time:'พาร์ทไทม์',intern:'ฝึกงาน',contractor:'สัญญาจ้าง'})[employee.employee_type]||employee.employee_type||'ไม่มีข้อมูล')}</dd></div><div><dt>วันเริ่มงาน</dt><dd>${employee.start_date?dateText(employee.start_date):'ไม่มีข้อมูล'}</dd></div><div><dt>อายุงาน</dt><dd>${years||'ไม่มีข้อมูลวันเริ่มงาน'}</dd></div><div><dt>ฐานเงินเดือน</dt><dd>${esc(salary)}</dd></div></dl></section><section class="sb-card"><h2>สิทธิการลา</h2><p class="sb-subtle">ประวัติด้านล่างคำนวณจากคำขอที่บันทึกไว้ บัญชียอดสิทธิ์รายประเภทและกติกานับวันยังไม่ได้กำหนดในระบบ</p><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>ประเภท</th><th>คำขอทั้งหมด</th><th>อนุมัติแล้ว</th><th>ใช้ไป (วันปฏิทิน)</th><th>สิทธิ์ทั้งหมด / คงเหลือ</th></tr></thead><tbody>${[...grouped.entries()].map(([type,item])=>`<tr><td>${esc(type)}</td><td>${item.total}</td><td>${item.approved}</td><td>${item.used}</td><td>ยังไม่มีข้อมูลสิทธิ์</td></tr>`).join('')||'<tr><td colspan="5" class="sb-empty">ยังไม่มีประวัติคำขอลา</td></tr>'}</tbody></table></div><p class="sb-profile-note">จำนวนวันใช้ไปเป็นจำนวนวันปฏิทินจากคำขอที่อนุมัติ ไม่ได้หักวันหยุดหรือคำนวณตามกะ</p></section><section class="sb-card"><h2>สิทธิการขาดงาน</h2><div class="sb-status">ยังไม่มีข้อมูลสิทธิ์หรือยอดขาดงานในระบบ ขณะนี้มีบันทึกลงเวลาของบัญชีนี้ ${attendance.length} รายการ ซึ่งไม่เพียงพอสำหรับสรุปจำนวนวันขาดงาน</div></section></div>`;
    const personal=view.querySelector('.sb-profile .sb-card');
     personal?.insertAdjacentHTML('beforeend',`<p class="sb-subtle">หากต้องการแก้ไขชื่อ ชื่อเล่น อีเมล หรือเบอร์ติดต่อ กรุณาส่งคำขอให้ HR ตรวจสอบ</p><form class="sb-form" id="sbProfileChangeForm"><label for="sbProfileChangeField">ข้อมูลที่ต้องการแก้ไข</label><select class="sb-input" id="sbProfileChangeField" required><option value="full_name">ชื่อและนามสกุล</option><option value="nickname">ชื่อเล่น</option><option value="email">อีเมล</option><option value="phone">เบอร์โทรติดต่อ</option><option value="emergency_phone">เบอร์โทรฉุกเฉิน</option></select><label for="sbProfileChangeValue">ข้อมูลใหม่ที่ต้องการ</label><input class="sb-input" id="sbProfileChangeValue" maxlength="200" required><label for="sbProfileChangeDetails">รายละเอียดเพิ่มเติม (ถ้ามี)</label><textarea class="sb-input" id="sbProfileChangeDetails" maxlength="1000" rows="2"></textarea><div id="sbProfileChangeMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอแก้ไขข้อมูลให้ HR</button></form>`);
    personal?.querySelector('#sbProfileChangeForm')?.addEventListener('submit',submitProfileChangeRequest);
  }

  function renderHrAttendanceView(view) {
    const today=bangkokDate(),activeEmployees=employees.filter(person=>person.status==='active'),todayRows=attendance.filter(row=>row.work_date===today).sort((a,b)=>String(b.clock_in_at||'').localeCompare(String(a.clock_in_at||'')));
    const present=new Set(todayRows.map(row=>row.employee_id)).size,working=todayRows.filter(row=>!row.clock_out_at).length,done=todayRows.filter(row=>row.clock_out_at).length;
    view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">การลงเวลาของทีม</div><h1>ลงเวลาเข้า–ออก</h1><p>เลือกพนักงานเพื่อบันทึกเวลาโดยใช้นาฬิกาฐานข้อมูล Supabase</p></div><div class="sb-leave-heading-mark" aria-hidden="true">◷</div></section><div class="sb-leave-summary"><article><span>พนักงานที่ลงเวลาแล้ว</span><b>${present}</b></article><article><span>กำลังทำงาน</span><b>${working}</b></article><article><span>ออกงานแล้ว</span><b>${done}</b></article><article><span>พนักงานปฏิบัติงาน</span><b>${activeEmployees.length}</b></article></div><section class="sb-card"><h2>บันทึกเวลาให้พนักงาน</h2><div class="sb-form-grid"><label>แผนก<select class="sb-input" id="sbAttendanceDepartment"><option value="">เลือกแผนก</option>${departments.map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select></label><label>พนักงาน<select class="sb-input" id="sbAttendanceEmployee" disabled><option value="">เลือกแผนกก่อน</option></select></label></div><p id="sbAttendancePunchStatus" class="sb-subtle">เลือกพนักงานเพื่อดูสถานะลงเวลาวันนี้</p><button type="button" class="sb-button secondary" id="sbAttendancePunch" disabled>ลงเวลาเข้างาน</button></section><section class="sb-card"><div class="sb-card-heading"><h2>รายการลงเวลาวันนี้</h2><span class="sb-result-count">${todayRows.length} รายการ</span></div>${renderAttendanceTable(todayRows,employees)}</section>`;
    const department=view.querySelector('#sbAttendanceDepartment'),employeeSelect=view.querySelector('#sbAttendanceEmployee'),status=view.querySelector('#sbAttendancePunchStatus'),button=view.querySelector('#sbAttendancePunch');
    const refresh=()=>{
      const id=employeeSelect.value,open=attendance.find(row=>row.employee_id===id&&!row.clock_out_at),record=attendance.find(row=>row.employee_id===id&&row.work_date===today);
      if(!id){status.textContent='เลือกพนักงานเพื่อดูสถานะลงเวลาวันนี้';button.disabled=true;button.textContent='ลงเวลาเข้างาน';delete button.dataset.action;return;}
      if(open){status.textContent=`ลงเวลาเข้า ${timeText(open.clock_in_at)} น. · ยังไม่มีเวลาออก`;button.disabled=false;button.textContent='ลงเวลาออก';button.dataset.action='clock_out';return;}
      if(record){status.textContent=`วันนี้ลงเวลาเข้า ${timeText(record.clock_in_at)} น. และออกงานแล้ว`;button.disabled=true;button.textContent='ลงเวลาครบแล้ว';delete button.dataset.action;return;}
      status.textContent='ยังไม่มีรายการลงเวลาวันนี้';button.disabled=false;button.textContent='ลงเวลาเข้างาน';button.dataset.action='clock_in';
    };
    department.addEventListener('change',()=>{
      const people=activeEmployees.filter(person=>person.department_id===department.value);
      employeeSelect.replaceChildren(new Option(people.length?'เลือกพนักงาน':'ไม่พบพนักงานในแผนกนี้',''));
      people.forEach(person=>employeeSelect.add(new Option(`${person.employee_code} · ${person.full_name}`,person.id)));
      employeeSelect.disabled=!people.length;refresh();
    });
    employeeSelect.addEventListener('change',refresh);
    button.addEventListener('click',async()=>{
      const employeeId=employeeSelect.value,action=button.dataset.action;
      if(!employeeId||!action||loading)return;
      setLoading(true);
      try{const {error}=await client.rpc('hr_record_attendance',{p_employee_id:employeeId,p_action:action});if(error)throw error;await reloadData();shell();showMessage('#sbGlobalMessage',action==='clock_in'?'บันทึกเวลาเข้างานให้พนักงานแล้ว':'บันทึกเวลาออกให้พนักงานแล้ว','success');}
      catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
      finally{setLoading(false);}
    });
  }

  function renderHomeView(view) {
    const hr=roleIsHr(profile),today=bangkokDate(),mine=employee?attendance.filter(row=>row.employee_id===employee.id&&row.work_date===today):[],open=employee?attendance.find(row=>row.employee_id===employee.id&&!row.clock_out_at):null,todayRecord=mine[0],todayRows=attendance.filter(row=>row.work_date===today),pending=leaves.filter(row=>row.status==='pending').length+approvalRequests.filter(row=>row.status==='pending').length;
    const clockTitle=open?'กำลังทำงาน':todayRecord?'วันนี้ลงเวลาครบแล้ว':'ยังไม่ได้ลงเวลาเข้า';
    const clockDetail=open?`ลงเวลาเข้า ${timeText(open.clock_in_at)} น. · วันที่ ${dateText(open.work_date)}`:todayRecord?`เข้า ${timeText(todayRecord.clock_in_at)} น. · ออก ${timeText(todayRecord.clock_out_at)} น.`:'บันทึกเวลาโดยใช้นาฬิกาฐานข้อมูล Supabase';
    if(hr){
      const activeEmployees=employees.filter(person=>person.status==='active'),presentIds=new Set(todayRows.map(row=>row.employee_id)),workingIds=new Set(todayRows.filter(row=>!row.clock_out_at).map(row=>row.employee_id)),doneIds=new Set(todayRows.filter(row=>row.clock_out_at).map(row=>row.employee_id));
      const recentRows=[...todayRows].sort((a,b)=>String(b.clock_in_at||'').localeCompare(String(a.clock_in_at||''))).slice(0,6),pendingLeaves=leaves.filter(row=>row.status==='pending').length,pendingApprovals=approvalRequests.filter(row=>row.status==='pending').length;
      const stats=[['พนักงานทั้งหมด',activeEmployees.length,'รายชื่อที่กำลังปฏิบัติงาน','♙','navy'],['เข้างานวันนี้',presentIds.size,'มีรายการลงเวลาเข้าแล้ว','✓','blue'],['ยังไม่มีรายการเข้า',Math.max(0,activeEmployees.length-presentIds.size),'ยังไม่พบรายการลงเวลาวันนี้','◷','amber'],['กำลังทำงาน',workingIds.size,'ยังไม่มีเวลาออกงาน','↗','green'],['ออกงานแล้ว',doneIds.size,'มีเวลาออกงานแล้ววันนี้','✓','violet']];
      view.innerHTML=`<section class="sb-dashboard-welcome"><div><div class="sb-dashboard-eyebrow">ระบบจัดการทรัพยากรบุคคล</div><h1>สวัสดีครับ <span aria-hidden="true">✦</span></h1><p>ภาพรวมการเข้างานของทีมในวันนี้</p></div><div class="sb-dashboard-date"><span aria-hidden="true">◷</span><div><small>วันที่วันนี้</small><b>${dateText(today)}</b></div></div></section><div class="sb-dashboard-stats">${stats.map(([label,value,note,icon,tone])=>`<article class="sb-dashboard-stat"><div class="sb-dashboard-stat-top"><span>${label}</span><span class="sb-dashboard-stat-icon ${tone}" aria-hidden="true">${icon}</span></div><b class="sb-dashboard-stat-value">${value}</b><small>${note}</small></article>`).join('')}</div><div class="sb-dashboard-content"><section class="sb-card"><div class="sb-dashboard-card-head"><div><h2>รายการลงเวลาล่าสุด</h2><p>รายการลงเวลาของทีมวันนี้</p></div><button type="button" class="sb-text-button" id="sbOpenAttendance">ดูประวัติทั้งหมด <span aria-hidden="true">→</span></button></div>${renderAttendanceTable(recentRows,employees)}</section><section class="sb-card sb-dashboard-pending"><div class="sb-dashboard-card-head"><div><h2>รายการที่รอตรวจสอบ</h2><p>คำขอจากพนักงานที่ HR ต้องพิจารณา</p></div><span class="sb-dashboard-pending-icon" aria-hidden="true">▣</span></div><div class="sb-dashboard-pending-row"><span>คำขอลา</span><b>${pendingLeaves}</b></div><div class="sb-dashboard-pending-row"><span>คำขออื่น ๆ</span><b>${pendingApprovals}</b></div><div class="sb-dashboard-pending-total">รวมคำขอรอพิจารณา <b>${pending}</b></div><button type="button" class="sb-button" id="sbOpenRequests">เปิดหน้าคำขออนุมัติ</button><div class="sb-dashboard-quick-punch"><h3>ลงเวลาอย่างรวดเร็ว</h3><label for="sbQuickDepartment">เลือกแผนก</label><select class="sb-input" id="sbQuickDepartment"><option value="">เลือกแผนก</option>${departments.map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select><label for="sbQuickEmployee">เลือกพนักงาน</label><select class="sb-input" id="sbQuickEmployee" disabled><option value="">เลือกแผนกก่อน</option></select><p id="sbQuickPunchStatus" class="sb-subtle">เลือกพนักงานเพื่อดูสถานะลงเวลาวันนี้</p><button type="button" class="sb-button secondary" id="sbQuickPunch" disabled>ลงเวลาเข้างาน</button></div></section></div>`;
      view.querySelector('#sbOpenAttendance')?.addEventListener('click',()=>{activeView='history';shell();});
      view.querySelector('#sbOpenRequests')?.addEventListener('click',()=>{activeView='leave';shell();});
      const quickDepartment=view.querySelector('#sbQuickDepartment'),quickEmployee=view.querySelector('#sbQuickEmployee'),quickStatus=view.querySelector('#sbQuickPunchStatus'),quickButton=view.querySelector('#sbQuickPunch');
      const refreshQuickPunch=()=>{
        const id=quickEmployee.value,openRecord=attendance.find(row=>row.employee_id===id&&!row.clock_out_at),todayRecord=attendance.find(row=>row.employee_id===id&&row.work_date===today);
        if(!id){quickStatus.textContent='เลือกพนักงานเพื่อดูสถานะลงเวลาวันนี้';quickButton.disabled=true;quickButton.textContent='ลงเวลาเข้างาน';delete quickButton.dataset.action;return;}
        if(openRecord){quickStatus.textContent=`ลงเวลาเข้า ${timeText(openRecord.clock_in_at)} น. · ยังไม่มีเวลาออก`;quickButton.disabled=false;quickButton.textContent='ลงเวลาออก';quickButton.dataset.action='clock_out';return;}
        if(todayRecord){quickStatus.textContent=`วันนี้ลงเวลาเข้า ${timeText(todayRecord.clock_in_at)} น. และออกงานแล้ว`;quickButton.disabled=true;quickButton.textContent='ลงเวลาครบแล้ว';delete quickButton.dataset.action;return;}
        quickStatus.textContent='ยังไม่มีรายการลงเวลาวันนี้';quickButton.disabled=false;quickButton.textContent='ลงเวลาเข้า';quickButton.dataset.action='clock_in';
      };
      quickDepartment.addEventListener('change',()=>{
        const selected=quickEmployee.value,people=employees.filter(person=>person.status==='active'&&person.department_id===quickDepartment.value);
        quickEmployee.replaceChildren(new Option(people.length?'เลือกพนักงาน':'ไม่พบพนักงานในแผนกนี้',''));
        people.forEach(person=>quickEmployee.add(new Option(`${person.employee_code} · ${person.full_name}`,person.id)));
        quickEmployee.disabled=!people.length;
        if(people.some(person=>person.id===selected))quickEmployee.value=selected;
        refreshQuickPunch();
      });
      quickEmployee.addEventListener('change',refreshQuickPunch);
      quickButton.addEventListener('click',async()=>{
        const employeeId=quickEmployee.value,action=quickButton.dataset.action;
        if(!employeeId||!action||loading)return;
        setLoading(true);
        try{const {error}=await client.rpc('hr_record_attendance',{p_employee_id:employeeId,p_action:action});if(error)throw error;await reloadData();renderView();showMessage('#sbGlobalMessage',action==='clock_in'?'บันทึกเวลาเข้างานให้พนักงานแล้ว':'บันทึกเวลาออกให้พนักงานแล้ว','success');}
        catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
        finally{setLoading(false);const button=root.querySelector('#sbQuickPunch');if(button&&!button.dataset.action)button.disabled=true;}
      });
      return;
    }
    const ownLeaves=leaves.filter(row=>row.employee_id===employee?.id).slice(0,5),ownRequests=approvalRequests.filter(row=>row.employee_id===employee?.id&&row.status==='pending').length;
    view.innerHTML=`<section class="sb-dashboard-welcome"><div><div class="sb-dashboard-eyebrow">หน้าแรกของฉัน</div><h1>สวัสดีครับ ${esc(employee?.full_name||profile.full_name)} <span aria-hidden="true">✦</span></h1><p>ข้อมูลส่วนตัว การลงเวลา และคำขอของคุณ</p></div><div class="sb-dashboard-date"><span aria-hidden="true">◷</span><div><small>วันนี้</small><b>${dateText(today)}</b></div></div></section><div class="sb-dashboard-content sb-employee-home-grid"><section class="sb-card sb-employee-clock-card"><div class="sb-dashboard-card-head"><div><h2>การลงเวลาของฉัน</h2><p>${dateText(today)}</p></div><span class="sb-dashboard-stat-icon ${open?'green':'blue'}" aria-hidden="true">◷</span></div><div class="sb-clock">${clockTitle}</div><p class="sb-subtle">${clockDetail}</p>${open?'<button class="sb-button" id="sbPunch">ลงเวลาออก</button>':todayRecord?'':'<button class="sb-button" id="sbPunch">ลงเวลาเข้า</button>'}</section><section class="sb-card"><div class="sb-dashboard-card-head"><div><h2>ข้อมูลบัญชี</h2><p>ข้อมูลที่ผูกกับบัญชีพนักงาน</p></div><span class="sb-dashboard-stat-icon navy" aria-hidden="true">♙</span></div><dl class="sb-employee-profile-summary"><div><dt>รหัสพนักงาน</dt><dd>${esc(employee?.employee_code||'—')}</dd></div><div><dt>แผนก</dt><dd>${esc(employee?.department_name||'ไม่ระบุ')}</dd></div><div><dt>ตำแหน่ง</dt><dd>${esc(employee?.position||'ไม่ระบุ')}</dd></div><div><dt>วันเริ่มงาน</dt><dd>${employee?.start_date?dateText(employee.start_date):'ไม่ระบุ'}</dd></div></dl><button type="button" class="sb-button secondary" id="sbOpenProfile">ดูโปรไฟล์ของฉัน</button></section><section class="sb-card"><div class="sb-dashboard-card-head"><div><h2>คำขอของฉัน</h2><p>ติดตามสถานะคำขอที่ส่งแล้ว</p></div><span class="sb-dashboard-stat-icon amber" aria-hidden="true">▣</span></div><div class="sb-dashboard-pending-row"><span>คำขอลารออนุมัติ</span><b>${leaves.filter(row=>row.employee_id===employee?.id&&row.status==='pending').length}</b></div><div class="sb-dashboard-pending-row"><span>คำขออื่นรออนุมัติ</span><b>${ownRequests}</b></div><button type="button" class="sb-button secondary" id="sbOpenMyLeave">เปิดคำขอลา</button></section><section class="sb-card"><div class="sb-dashboard-card-head"><div><h2>ตารางวันหยุดแผนก</h2><p>ดูวันที่ทีมมีวันลา</p></div><span class="sb-dashboard-stat-icon violet" aria-hidden="true">▦</span></div><p class="sb-subtle">ตรวจสอบตารางวันลาและข้อมูลของแผนกได้จากปฏิทิน</p><button type="button" class="sb-button secondary" id="sbOpenCalendar">เปิดปฏิทินแผนก</button></section><section class="sb-card sb-wide"><div class="sb-dashboard-card-head"><div><h2>คำขอลาล่าสุดของฉัน</h2><p>แสดงคำขอลาและสถานะล่าสุด</p></div></div>${renderLeaveTable(ownLeaves,employees,false)}</section><section class="sb-card sb-wide"><div class="sb-dashboard-card-head"><div><h2>ประวัติลงเวลาล่าสุด</h2><p>รายการลงเวลาของคุณ</p></div></div>${renderAttendanceTable(attendance.filter(row=>row.employee_id===employee?.id).slice(0,8),employees)}</section></div>`;
    view.querySelector('#sbPunch')?.addEventListener('click',()=>punch(open?'clock_out':'clock_in'));
    view.querySelector('#sbOpenProfile')?.addEventListener('click',()=>{activeView='profile';shell();});
    view.querySelector('#sbOpenMyLeave')?.addEventListener('click',()=>{activeView='leave';shell();});
    view.querySelector('#sbOpenCalendar')?.addEventListener('click',()=>{activeView='calendar';shell();});
    bindLeaveDecisions(view);
  }

  let leaveEntitlements=[],disciplineRows=[],disciplineAvailable=false,scheduleRequests=[];
  function connectedAssignment(id,date) {
    return shiftAssignments.filter(row=>row.employee_id===id&&row.effective_from<=date&&(!row.effective_to||row.effective_to>=date)).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0]||null;
  }
  function connectedWeeklyOff(id,date) {
    const saved=companySettings?.settings?.weeklyDaysOff||{},assignment=connectedAssignment(id,date);
    if(assignment&&Array.isArray(saved[assignment.id]))return saved[assignment.id];
    const previous=shiftAssignments.filter(row=>row.employee_id===id&&row.effective_from<=date&&Array.isArray(saved[row.id])).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0];
    return previous?saved[previous.id]:[];
  }
  function connectedShift(id,date) {
    const assignment=connectedAssignment(id,date),change=WorkTimeHR.shiftChange(scheduleRequests,id,date,assignment?.effective_from||'');
    return shifts.find(row=>row.id===(change?.fields?.requestedShift||assignment?.shift_id))||null;
  }
  function connectedRosterDay(person,date) {
    if(WorkTimeHR.dayOff(scheduleRequests,person.id,date,connectedWeeklyOff(person.id,date)))return {off:true};
    const leave=leaves.find(r=>r.employee_id===person.id&&r.status==='approved'&&r.start_date<=date&&r.end_date>=date);if(leave)return {off:false,label:'ลา · '+leave.leave_type};
    const shift=connectedShift(person.id,date);
    return {off:false,label:shift?shift.name+' · '+String(shift.work_start).slice(0,5)+'–'+String(shift.work_end).slice(0,5):'ยังไม่กำหนดกะ'};
  }
  function connectedCalendarDay(person,date) {
    if(WorkTimeHR.dayOff(scheduleRequests,person.id,date,connectedWeeklyOff(person.id,date)))return {kind:'off'};
    const leave=leaves.find(r=>r.employee_id===person.id&&r.status==='approved'&&r.start_date<=date&&r.end_date>=date);
    const partial=leave&&['morning','afternoon'].includes(leave.duration_part);
    if(leave&&!partial)return {kind:'leave',note:leave.leave_type};
    const shift=connectedShift(person.id,date);
    if(!shift)return {kind:'unassigned',note:partial?'ลาครึ่งวัน':''};
    return {kind:'shift',name:shift.name,start:shift.work_start,end:shift.work_end,
      note:partial?'ลา'+(leave.duration_part==='morning'?'ครึ่งวันช่วงเช้า':'ครึ่งวันช่วงบ่าย'):''};
  }
  function renderConnectedRoster(view,month) {
    const hr=roleIsHr(profile),people=employees.filter(p=>p.status==='active').map(p=>({
      id:p.id,code:p.employee_code,name:p.full_name,position:p.position,departmentId:p.department_id,department:p.department_name,startDate:p.start_date,source:p
    }));
    const panel=document.createElement('section');panel.className='sb-card sb-wide';
    view.prepend(panel);
    WorkTimeCalendar.mount(panel,{people,departments:hr?departments:departments.filter(d=>d.id===employee?.department_id),
      initialMonth:month,notice:hr?'':'แสดงข้อมูลตารางงานของบัญชีที่เข้าสู่ระบบ',
      getDay:(p,date)=>connectedCalendarDay(p.source,date)},connectedCalendarState);
  }
  function printConnectedRequest(row,isLeave=false,download=false) {
    const person=employees.find(p=>p.id===row.employee_id)||{},fields=isLeave?{leaveType:row.leave_type,start:row.start_date,end:row.end_date,period:row.duration_part}:{...(row.fields||{})};
    if(fields.requestedShift){const shift=shifts.find(s=>s.id===fields.requestedShift);if(shift)fields.requestedShift=shift.name+' · '+String(shift.work_start).slice(0,5)+'–'+String(shift.work_end).slice(0,5);}
    const labels={leaveType:'ประเภทการลา',start:'วันเริ่ม',end:'วันสิ้นสุด',period:'ช่วงการลา',...approvalFieldLabels};
    const who={name:person.full_name,code:person.employee_code,department:person.department_name},title=isLeave?'คำขอลา':approvalLabels[row.request_type]||row.request_type,details=isLeave?row.reason:row.details,status=statusTh(row.status),created=String(row.created_at||'').slice(0,10),reviewed=row.review_reason||row.decision_note||'',rows=WorkTimeHR.requestRows(who,fields,details,status,created,reviewed,labels);if(download){WorkTimeHR.downloadPdf(title,rows,title+'_'+(person.employee_code||row.id));return;}WorkTimeHR.printHtml('คำขออนุมัติ',WorkTimeHR.requestDocument(who,title,fields,details,status,created,reviewed,labels),()=>showMessage('#sbGlobalMessage','กรุณาอนุญาตหน้าต่างพิมพ์','error'),rows);
  }
  function renderEntitlementPanel(view,hr) {
    const year=String(new Date().getFullYear()),people=hr?employees.filter(p=>p.status==='active'):[employee].filter(Boolean);
    const panel=document.createElement('section');panel.className='sb-card sb-wide';
    panel.innerHTML=`<h2>สิทธิ์การลา</h2><div class="sb-form-grid"><label>พนักงาน<select class="sb-input" data-ent-person>${people.map(p=>`<option value="${esc(p.id)}">${esc(p.full_name)}</option>`).join('')}</select></label><label>ปี ค.ศ.<input class="sb-input" type="number" min="2000" max="2200" value="${year}" data-ent-year></label></div><div data-ent-table></div>${hr?`<form class="sb-form" data-ent-form><label>ประเภทการลา<select class="sb-input" name="type">${WorkTimeHR.leaveTypes.map(t=>`<option>${esc(t)}</option>`).join('')}</select></label><label>จำนวนวันที่ได้รับสิทธิ์<input class="sb-input" name="days" type="number" min="0" max="366" step="0.5" required></label><button class="sb-button" type="submit">บันทึกสิทธิ์</button></form>`:''}`;
    view.append(panel);
    const person=panel.querySelector('[data-ent-person]'),yearInput=panel.querySelector('[data-ent-year]');
    function draw(){
      const y=yearInput.value,id=person.value,types=[...new Set([...WorkTimeHR.leaveTypes,...leaveEntitlements.filter(r=>r.employee_id===id&&String(r.leave_year)===y).map(r=>r.leave_type)])];
      panel.querySelector('[data-ent-table]').innerHTML=`<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>ประเภท</th><th>ได้รับสิทธิ์</th><th>ใช้ไป</th><th>คงเหลือ</th></tr></thead><tbody>${types.map(type=>{const ent=leaveEntitlements.find(r=>r.employee_id===id&&String(r.leave_year)===y&&r.leave_type===type),used=leaves.filter(r=>r.employee_id===id&&r.status==='approved'&&r.leave_type===type).reduce((n,r)=>n+WorkTimeHR.usedDays(r.start_date,r.end_date,r.duration_part,y),0);return `<tr><td>${esc(type)}</td><td>${ent?ent.total_days:'ยังไม่กำหนด'}</td><td>${used}</td><td>${ent?Math.max(0,Number(ent.total_days)-used):'—'}</td></tr>`;}).join('')}</tbody></table></div>`;
    }
    person.addEventListener('change',draw);yearInput.addEventListener('change',draw);draw();
    panel.querySelector('[data-ent-form]')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,year=Number(yearInput.value),days=Number(form.elements.days.value);
      if(!person.value||!Number.isInteger(year)||year<2000||year>2200||!Number.isFinite(days)||days<0||days>366)return;
      setLoading(true);try{const {error}=await client.from('leave_entitlements').upsert({company_id:profile.company_id,employee_id:person.value,leave_year:year,leave_type:form.elements.type.value,total_days:days,updated_by:session.id},{onConflict:'employee_id,leave_year,leave_type'});if(error)throw error;await reloadData();renderView();showMessage('#sbGlobalMessage','บันทึกสิทธิ์การลาแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
    });
  }
  function renderConnectedDiscipline(view) {
    if(!disciplineAvailable){view.innerHTML='<section class="sb-card"><h2>หนังสือเตือนและการลงโทษ</h2><p>กรุณาใช้ migration 202611250001_hr_rosters_and_documents.sql ก่อนใช้งาน</p></section>';return;}
    view.innerHTML=`<section class="sb-card"><h2>บันทึกหนังสือเตือนและการลงโทษ</h2><form id="sbDisciplineForm" class="sb-form"><label>พนักงาน<select class="sb-input" name="employee" required><option value="">เลือกพนักงาน</option>${employees.filter(p=>p.status==='active').map(p=>`<option value="${esc(p.id)}">${esc(p.employee_code)} · ${esc(p.full_name)}</option>`).join('')}</select></label><label>ประเภทการเตือน<select class="sb-input" name="selection">${Object.entries(WorkTimeHR.warningTypes).map(([key,label])=>`<option value="${key}">${esc(label)}</option>`).join('')}</select></label><label>โทษสถานใด?<select class="sb-input" name="severity"><option>สถานเบา</option><option>สถานหนัก</option><option>สถานร้ายแรง</option></select></label><label>วันที่ออกเอกสาร<input class="sb-input" name="date" type="date" value="${bangkokDate()}" required></label><label>รายละเอียดเหตุการณ์<textarea class="sb-input" name="details" maxlength="12000" required></textarea></label><label>ข้อบังคับหรือระเบียบที่เกี่ยวข้อง<textarea class="sb-input" name="regulation" maxlength="1000"></textarea></label><label>หากมีการกระทำผิดซ้ำ<textarea class="sb-input" name="consequence" maxlength="1000">${esc(WorkTimeHR.consequence('verbal'))}</textarea></label>${[['issuer','ผู้ออกใบเตือน'],['supervisor','ผู้บังคับบัญชา'],['generalManager','ผู้จัดการทั่วไป']].map(([key,label])=>`<label>${label}<input class="sb-input" name="${key}" maxlength="120"></label>`).join('')}<button class="sb-button" type="submit">บันทึกประวัติ</button></form></section><section class="sb-card sb-wide"><h2>ประวัติหนังสือเตือน</h2><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>พนักงาน</th><th>ประเภท</th><th>เอกสาร</th></tr></thead><tbody>${disciplineRows.map(r=>`<tr><td>${dateText(r.incident_date)}</td><td>${esc(employees.find(p=>p.id===r.employee_id)?.full_name||'—')}</td><td>${esc(WorkTimeHR.typeLabel(r.form_data?.selection||r.record_type))}</td><td><button class="sb-button secondary" data-discipline-print="${esc(r.id)}">พิมพ์</button> <button class="sb-button secondary" data-discipline-pdf="${esc(r.id)}">ดาวน์โหลด PDF</button></td></tr>`).join('')||'<tr><td colspan="4">ยังไม่มีประวัติ</td></tr>'}</tbody></table></div></section>`;
    view.insertAdjacentHTML('afterbegin',`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">เอกสารและประวัติพนักงาน</div><h1>หนังสือเตือนและการลงโทษ</h1><p>บันทึกเหตุการณ์และเรียกดูเอกสารที่ออกให้พนักงาน</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▤</div></section><div class="sb-shift-summary"><article><span>ประวัติทั้งหมด</span><b>${disciplineRows.length}</b></article><article><span>พนักงานปฏิบัติงาน</span><b>${employees.filter(person=>person.status==='active').length}</b></article></div>`);
    const form=view.querySelector('#sbDisciplineForm');
    form.elements.selection.addEventListener('change',()=>{form.elements.consequence.value=WorkTimeHR.consequence(form.elements.selection.value);});
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(loading)return;
      const data=Object.fromEntries(new FormData(form)),selection=data.selection;
      const recordType=selection==='verbal'?'verbal':selection==='written1'||selection==='written2'?'written':selection==='written3'?'final_written':selection==='suspension'?'suspension':'other';
      setLoading(true);try{
        const {error}=await client.from('disciplinary_records').insert({company_id:profile.company_id,employee_id:data.employee,incident_date:data.date,record_type:recordType,subject:WorkTimeHR.typeLabel(selection),details:data.details.trim(),action_taken:data.consequence.trim(),form_data:{selection,severity:data.severity,regulation:data.regulation,issuer:data.issuer,supervisor:data.supervisor,generalManager:data.generalManager},status:'issued',created_by:session.id,updated_by:session.id});
        if(error)throw error;await reloadData();renderView();showMessage('#sbGlobalMessage','บันทึกประวัติแล้ว','success');
      }catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
    });
    view.querySelectorAll('[data-discipline-pdf],[data-discipline-print]').forEach(button=>button.addEventListener('click',()=>{
      const row=disciplineRows.find(r=>r.id===(button.dataset.disciplinePdf||button.dataset.disciplinePrint)),person=employees.find(p=>p.id===row?.employee_id)||{};
      if(row){const who={name:person.full_name,code:person.employee_code,position:person.position,department:person.department_name};if(button.dataset.disciplinePdf)WorkTimeHR.downloadPdf('หนังสือเตือนและการลงโทษ',WorkTimeHR.disciplineRows(who,row),'หนังสือเตือน_'+(who.code||row.id));else WorkTimeHR.printHtml('หนังสือเตือนและการลงโทษ',WorkTimeHR.disciplineDocument(who,row),()=>showMessage('#sbGlobalMessage','กรุณาอนุญาตหน้าต่างพิมพ์','error'),WorkTimeHR.disciplineRows(who,row));}
    }));
  }
  function renderLeaveView(view) {
    const hr=roleIsHr(profile);
    if(hr){
      const pendingCount=leaves.filter(row=>row.status==='pending').length,approvedCount=leaves.filter(row=>row.status==='approved').length,rejectedCount=leaves.filter(row=>row.status==='rejected').length;
       view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">จัดการคำขอของพนักงาน</div><h1>คำขอลา</h1><p>ตรวจสอบข้อมูลและบันทึกผลการพิจารณาจากรายการในฐานข้อมูล</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▣</div></section><div class="sb-leave-summary"><article><span>รอพิจารณา</span><b>${pendingCount}</b></article><article><span>อนุมัติแล้ว</span><b>${approvedCount}</b></article><article><span>ไม่อนุมัติ</span><b>${rejectedCount}</b></article><article><span>คำขอทั้งหมด</span><b>${leaves.length}</b></article></div><section class="sb-card"><div class="sb-leave-list-heading"><div><h2>รายการคำขอ</h2><p>กดดูเหตุผลก่อนพิจารณา และบันทึกผลจากรายการด้านล่าง</p></div><div class="sb-leave-filters"><label>สถานะ<select class="sb-input" id="sbLeaveStatusFilter"><option value="pending">รอพิจารณา</option><option value="all">ทุกสถานะ</option><option value="approved">อนุมัติแล้ว</option><option value="rejected">ไม่อนุมัติ</option><option value="cancelled">ยกเลิก</option></select></label><label>ประเภทการลา<select class="sb-input" id="sbLeaveTypeFilter"><option value="all">ทุกประเภทการลา</option>${WorkTimeHR.leaveTypes.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select></label><label>ค้นหาพนักงาน<input class="sb-input" id="sbLeaveSearch" type="search" placeholder="พิมพ์ชื่อหรือรหัสพนักงาน"></label></div></div><div id="sbLeaveReviewTable"></div></section>`;
       const statusFilter=view.querySelector('#sbLeaveStatusFilter'),typeFilter=view.querySelector('#sbLeaveTypeFilter'),search=view.querySelector('#sbLeaveSearch'),table=view.querySelector('#sbLeaveReviewTable');
      const draw=()=>{
        const term=search.value.trim().toLocaleLowerCase('th'),status=statusFilter.value;
        const rows=leaves.filter(row=>{
          const person=employees.find(item=>item.id===row.employee_id),text=`${person?.full_name||''} ${person?.employee_code||''} ${row.leave_type||''}`.toLocaleLowerCase('th');
          return (status==='all'||row.status===status)&&(typeFilter.value==='all'||row.leave_type===typeFilter.value)&&(!term||text.includes(term));
        }).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
        table.innerHTML=renderLeaveTable(rows,employees,true);
        bindLeaveDecisions(table);
      };
       statusFilter.addEventListener('change',draw);typeFilter.addEventListener('change',draw);search.addEventListener('input',draw);draw();
      renderEntitlementPanel(view,true);
      return;
    }
    const demoLeaveOrder=['ลากิจ (รับค่าจ้าง)','ลากิจ (ไม่รับค่าจ้าง)','ลาป่วย (มีใบรับรองแพทย์)','ลาป่วย (ไม่มีใบรับรองแพทย์)','ลาทหาร','ลาคลอด','ลาพักร้อน','ลาทำหมัน','ลาวันเกิด','ลาตรวจสุขภาพประจำปี','ลาดูแลบุตร','ลาฉุกเฉิน'];
    view.innerHTML=`<div class="sb-grid"><section class="sb-card"><h2>${hr?'คำขอลาที่ต้องพิจารณา':'ส่งคำขอลา'}</h2>${hr?'<p class="sb-subtle">อนุมัติหรือไม่อนุมัติคำขอจากข้อมูลในฐานข้อมูล</p>':`<form class="sb-form" id="sbLeaveForm"><label for="sbLeaveType">ประเภทการลา</label><select class="sb-input" id="sbLeaveType" required><option value="" selected disabled>เลือกประเภทการลา</option>${demoLeaveOrder.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select><div class="sb-form-grid"><div><label for="sbLeaveStart">วันเริ่ม</label><input class="sb-input" id="sbLeaveStart" type="date" min="${todayISO()}" required></div><div><label for="sbLeaveEnd">วันสิ้นสุด</label><input class="sb-input" id="sbLeaveEnd" type="date" min="${todayISO()}" required></div></div><label for="sbLeaveDuration">ช่วงการลา</label><select class="sb-input" id="sbLeaveDuration"><option value="full">เต็มวัน / หลายวัน</option><option value="morning">ครึ่งวันช่วงเช้า</option><option value="afternoon">ครึ่งวันช่วงบ่าย</option></select><label for="sbLeaveReason">เหตุผล</label><textarea class="sb-input" id="sbLeaveReason" rows="3" maxlength="1000" required></textarea><div id="sbLeaveMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">ส่งคำขอลา</button></form>`}</section><section class="sb-card"><h2>${hr?'สรุปสถานะ':'สถานะคำขอของฉัน'}</h2>${renderLeaveTable(leaves,employees,hr)}</section>${hr?`<section class="sb-card sb-wide"><h2>รายการทั้งหมด</h2>${renderLeaveTable(leaves,employees,true)}</section>`:''}</div>`;
    renderEntitlementPanel(view,hr);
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
    if(type==='shift_change')return [];
    if(type==='offday_change')return [['offDate','วันหยุดเดิม','date'],['workDate','วันที่ต้องการหยุดแทน','date']];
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

  function renderApprovalsView(view,kind='all') {
    const hr=roleIsHr(profile);
    if(!approvalsAvailable){view.innerHTML=`<section class="sb-card"><h2>${kind==='document'?'คำขอเอกสาร':'คำขออนุมัติ'}</h2><div class="sb-status error">ตารางคำขออนุมัติยังไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>`;return;}
    if(hr){
      const sourceRows=kind==='document'?approvalRequests.filter(row=>row.request_type==='document'):kind==='other'?approvalRequests.filter(row=>row.request_type!=='document'):approvalRequests;
      const pageTitle=kind==='document'?'คำขอเอกสาร':'คำขออื่น ๆ',categories=kind==='document'?[['all','ทุกประเภทเอกสาร'],...documentTypes.map(value=>[value,documentTypeLabels[value]||value])]:[['all','คำขอทั่วไป'],...Object.entries(approvalLabels).filter(([key])=>key!=='document')];
      const pendingCount=sourceRows.filter(row=>row.status==='pending').length,approvedCount=sourceRows.filter(row=>row.status==='approved').length,rejectedCount=sourceRows.filter(row=>row.status==='rejected').length;
      view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">คำขอจากพนักงาน</div><h1>${pageTitle}</h1><p>${kind==='document'?'ตรวจสอบคำขอเอกสาร รายละเอียด ไฟล์แนบ และบันทึกผลการพิจารณา':'ตรวจสอบคำขอทั่วไป รายละเอียด ไฟล์แนบ และบันทึกผลการพิจารณา'}</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▧</div></section><div class="sb-leave-summary"><article><span>รอพิจารณา</span><b>${pendingCount}</b></article><article><span>อนุมัติแล้ว</span><b>${approvedCount}</b></article><article><span>ไม่อนุมัติ</span><b>${rejectedCount}</b></article><article><span>คำขอทั้งหมด</span><b>${sourceRows.length}</b></article></div><section class="sb-card"><div class="sb-leave-list-heading"><div><h2>รายการ${pageTitle}</h2><p>ใช้ตัวกรองเพื่อค้นหาและตรวจสอบรายการ</p></div><div class="sb-approval-filters"><label>สถานะ<select class="sb-input" id="sbApprovalStatusFilter"><option value="pending">รอพิจารณา</option><option value="all">ทุกสถานะ</option><option value="approved">อนุมัติแล้ว</option><option value="rejected">ไม่อนุมัติ</option></select></label><label>ประเภท<select class="sb-input" id="sbApprovalCategoryFilter">${categories.map(([value,label])=>`<option value="${esc(value)}">${esc(label)}</option>`).join('')}</select></label><label>ค้นหาพนักงานหรือรายละเอียด<input class="sb-input" id="sbApprovalSearch" type="search" placeholder="ชื่อ รหัส หรือคำค้น"></label></div></div><div id="sbApprovalReviewTable"></div></section>`;
      const status=view.querySelector('#sbApprovalStatusFilter'),category=view.querySelector('#sbApprovalCategoryFilter'),search=view.querySelector('#sbApprovalSearch'),table=view.querySelector('#sbApprovalReviewTable');
      const draw=()=>{
        const term=search.value.trim().toLocaleLowerCase('th');
        const rows=sourceRows.filter(row=>{
          const person=employees.find(item=>item.id===row.employee_id),haystack=[person?.full_name,person?.employee_code,person?.department_name,approvalLabels[row.request_type]||row.request_type,row.details,JSON.stringify(row.fields||{})].join(' ').toLocaleLowerCase('th');
           const categoryMatches=category.value==='all'||(kind==='document'?row.fields?.documentType===category.value:row.request_type===category.value);
           return (status.value==='all'||row.status===status.value)&&categoryMatches&&(!term||haystack.includes(term));
        }).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
        table.innerHTML=renderApprovalTable(rows,true);
        bindApprovalDecisions(table);
      };
      [status,category].forEach(control=>control.addEventListener('change',draw));search.addEventListener('input',draw);draw();
      return;
    }
    const fields=`<div class="sb-form-grid" id="sbApprovalFields"></div>`,documentOnly=kind==='document',requestRows=documentOnly?approvalRequests.filter(row=>row.request_type==='document'):approvalRequests;
    view.innerHTML=`<div class="sb-grid">${hr?'':`<section class="sb-card"><h2>${documentOnly?'ส่งคำขอเอกสาร':'ส่งคำขอใหม่'}</h2>${documentOnly?'<p class="sb-subtle">เลือกประเภทเอกสาร ระบุจำนวนชุดและวันที่ต้องการ พร้อมให้ข้อมูลเพิ่มเติมแก่ HR</p>':''}<form class="sb-form" id="sbApprovalForm"><label for="sbApprovalType">${documentOnly?'ประเภทคำขอ':'ประเภทคำขอ'}</label><select class="sb-input" id="sbApprovalType" required>${documentOnly?'<option value="document">ขอเอกสารบริษัท</option>':Object.entries(approvalLabels).map(([value,label])=>`<option value="${value}">${esc(label)}</option>`).join('')}</select>${fields}<label for="sbApprovalDetails">รายละเอียดเพิ่มเติม</label><textarea class="sb-input" id="sbApprovalDetails" maxlength="${documentOnly?1000:2000}" rows="3" placeholder="${documentOnly?'ระบุเหตุผล ช่วงวันที่ หรือข้อมูลที่ HR ควรทราบ':''}"></textarea><label for="sbApprovalFiles">${documentOnly?'เอกสารประกอบคำขอ (ถ้ามี) · สูงสุด 3 ไฟล์, 2 MB รวม':'ไฟล์แนบ (สูงสุด 4 ไฟล์, 2 MB รวม)'}</label><input class="sb-input" id="sbApprovalFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple><div id="sbApprovalMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${documentOnly?'ส่งคำขอให้ HR':'ส่งคำขอ'}</button></form></section>`}<section class="sb-card ${hr?'sb-wide':''}"><h2>${hr?'คำขอจากพนักงาน':documentOnly?'คำขอเอกสารของฉัน':'คำขอของฉัน'}</h2>${(hr||documentOnly)&&requestRows.some(row=>row.request_type==='document')?'<p class="sb-subtle sb-document-notice">การขอเอกสารต่างๆ ต้องแจ้งล่วงหน้า 3 วันทำการ</p>':''}${renderApprovalTable(requestRows,hr)}</section></div>`;
    if(!hr){const type=view.querySelector('#sbApprovalType');type.addEventListener('change',()=>renderApprovalFields(view.querySelector('#sbApprovalFields'),type.value));renderApprovalFields(view.querySelector('#sbApprovalFields'),type.value);view.querySelector('#sbApprovalForm').addEventListener('submit',submitApprovalRequest);}
    bindApprovalDecisions(view);
  }

  function renderApprovalFields(container,type) {
    if(type==='shift_change'){
      const month=bangkokDate().slice(0,7),current=connectedShift(employee?.id,month+'-01');
      container.innerHTML=`<div><label>เดือนที่เริ่มมีผล<input class="sb-input" name="effectiveMonth" type="month" min="${month}" value="${month}" required></label></div><div><label>กะเดิม<input class="sb-input" data-current-shift readonly value="${esc(current?current.name+' · '+String(current.work_start).slice(0,5)+'–'+String(current.work_end).slice(0,5):'ยังไม่กำหนดกะ')}"></label></div><div><label>กะที่ต้องการ<select class="sb-input" name="requestedShift" required><option value="">เลือกกะ</option>${shifts.filter(x=>x.active).map(x=>`<option value="${esc(x.id)}">${esc(x.name)} · ${esc(String(x.work_start).slice(0,5))}–${esc(String(x.work_end).slice(0,5))}</option>`).join('')}</select></label></div>`;
      container.querySelector('[name="effectiveMonth"]').addEventListener('change',event=>{const shift=connectedShift(employee?.id,event.target.value+'-01');container.querySelector('[data-current-shift]').value=shift?shift.name+' · '+String(shift.work_start).slice(0,5)+'–'+String(shift.work_end).slice(0,5):'ยังไม่กำหนดกะ';});
      return;
    }
      container.innerHTML=approvalFieldSpec(type).map(([name,label,inputType])=>inputType==='select'?`<div><label for="sbApproval_${name}">หัวข้อประเภทเอกสาร</label><select class="sb-input" id="sbApproval_${name}" name="${name}" required><option value="">เลือกประเภทเอกสาร</option>${documentTypes.map(item=>`<option value="${esc(item)}">${esc(documentTypeLabels[item]||item)}</option>`).join('')}</select></div>`: `<div><label for="sbApproval_${name}">${esc(label)}</label><input class="sb-input" id="sbApproval_${name}" name="${name}" type="${inputType}" ${inputType==='number'?(name==='documentCopies'?'min="1" max="20" step="1" value="1" required':'min="0" step="0.01"'):name==='neededBy'?`min="${addBusinessDays(bangkokDate(),3)}" required`:'required'}></div>`).join('')+(type==='document'?'<div class="sb-document-type-description" id="sbDocumentTypeDescription"><b>รายละเอียดประเภทเอกสาร</b><p>เลือกประเภทเอกสารเพื่ออ่านรายละเอียด</p></div><p class="sb-subtle sb-document-notice">การขอเอกสารต่างๆ ต้องแจ้งล่วงหน้า 3 วันทำการ</p>':'');
      if(type==='document'){
        const descriptions={
          'หนังสือรับรองการทำงาน':'ขอหนังสือรับรองสถานะการทำงานและข้อมูลตำแหน่งงานของพนักงาน',
          'หนังสือรับรองเงินเดือน':'ขอหนังสือรับรองข้อมูลเงินเดือนตามข้อมูลที่บริษัทมี',
          'สำเนาสัญญาจ้าง':'ขอสำเนาสัญญาจ้างงานที่เกี่ยวข้องกับพนักงาน',
          [documentTypes[3]]:'ขอแบบฟอร์มลาออก และโปรดระบุวันทำงานวันสุดท้ายในรายละเอียดเพิ่มเติม',
          'เอกสารรับรองการทำงานนอกสถานที่/ออกกอง':'ขอเอกสารรับรองการทำงานนอกสถานที่หรือการออกกอง พร้อมระบุวันและภารกิจ',
          'เอกสารอื่น ๆ':'ระบุชื่อเอกสารและวัตถุประสงค์ที่ต้องการในรายละเอียดเพิ่มเติม'
        };
        const picker=container.querySelector('[name="documentType"]'),description=container.querySelector('#sbDocumentTypeDescription p');
        picker.addEventListener('change',()=>{description.textContent=descriptions[picker.value]||'เลือกประเภทเอกสารเพื่ออ่านรายละเอียด';});
      }
  }

  function renderApprovalTable(rows,canReview) {
    const fileLinks=(files,label)=>{
      const links=(files||[]).map(file=>['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)&&String(file.data||'').startsWith(`data:${file.type};base64,`)?`<a href="${esc(file.data)}" target="_blank" rel="noopener">เปิด ${esc(file.name||'ไฟล์แนบ')} ↗</a>`:'').filter(Boolean);
      return links.length?`<small class="sb-subtle"><br>${esc(label)}: ${links.join(' · ')}</small>`:'';
    };
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr>${canReview?'<th>พนักงาน</th><th>แผนก</th>':''}<th>ประเภท</th><th>รายละเอียดและเอกสาร</th><th>สถานะ</th><th>ส่งเมื่อ</th>${canReview?'<th>พิจารณา</th>':''}<th>เอกสาร</th></tr></thead><tbody>${rows.map(row=>{
       const fields=row.fields||{},person=employees.find(p=>p.id===row.employee_id),summary=Object.entries(fields).filter(([key,value])=>key!=='hrManagerSignature'&&value!==''&&value!=null).map(([key,value])=>{const shift=key==='requestedShift'?shifts.find(s=>s.id===value):null,shown=key==='documentType'?(documentTypeLabels[value]||value):value;return `${approvalFieldLabels[key]||key}: ${shift?shift.name+' · '+String(shift.work_start).slice(0,5)+'–'+String(shift.work_end).slice(0,5):shown}`;}).join(' · '),employeeFiles=row.attachments||[],resultFiles=row.result_attachments||[],isDocument=row.request_type==='document';
      const resultUpload=canReview&&isDocument&&row.status==='approved'?`<div class="sb-result-upload"><input class="sb-input" type="file" data-approval-result-files="${esc(row.id)}" accept=".pdf,image/png,image/jpeg,image/webp" multiple><small>แนบเอกสาร HR ตอบกลับ (สูงสุด 4 ไฟล์รวม, 2 MB)</small></div>`:'';
      const decisions=row.status==='pending'?`${isDocument?`<label class="sb-document-signature">ลงชื่อผู้จัดการแผนกทรัพยากรบุคคล<input class="sb-input" data-approval-signature="${esc(row.id)}" maxlength="120" required placeholder="พิมพ์ชื่อเพื่อยืนยัน"></label>`:''}<button class="sb-button" data-approval-approve="${esc(row.id)}">อนุมัติ</button> <button class="sb-button danger" data-approval-reject="${esc(row.id)}">ไม่อนุมัติ</button>`:canReview&&isDocument&&row.status==='approved'?`<button class="sb-button secondary" data-document-pdf="${esc(row.id)}">ส่งออก PDF สำหรับประทับตรา</button>`:'—';
      const signature=row.fields?.hrManagerSignature?`<small class="sb-subtle"><br>ลงชื่อผู้จัดการ HR: ${esc(row.fields.hrManagerSignature)}</small>`:'';
      return `<tr>${canReview?`<td>${esc(person?.full_name||"—")}</td><td>${esc(person?.department_name||"—")}</td>`:""}<td>${esc(approvalLabels[row.request_type]||row.request_type)}</td><td>${esc(summary||row.details||'—')}${signature}${row.details?`<small class="sb-subtle"><br>รายละเอียด/เหตุผล: ${esc(row.details)}</small>`:''}${fileLinks(employeeFiles,'ไฟล์จากพนักงาน')}${fileLinks(resultFiles,'เอกสารจาก HR')}${resultUpload}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span>${row.review_reason?`<div class="sb-rejection-reason"><b>เหตุผลที่ไม่อนุมัติ</b><p>${esc(row.review_reason)}</p></div>`:''}</td><td>${dateText(String(row.created_at||'').slice(0,10))}</td>${canReview?`<td>${decisions}</td>`:''}<td><button class="sb-button secondary" data-request-print="${esc(row.id)}">พิมพ์</button> <button class="sb-button secondary" data-request-pdf="${esc(row.id)}">ดาวน์โหลด PDF</button></td></tr>`;
    }).join('')||`<tr><td colspan="${canReview?8:5}" class="sb-empty">ยังไม่มีคำขอ</td></tr>`}</tbody></table></div>`;
  }

  function printApprovedDocumentPdf(row) {
    const employeeRow=employees.find(item=>item.id===row.employee_id),fields=row.fields||{},printWindow=window.open('','_blank');
    if(!printWindow){showMessage('#sbGlobalMessage','เบราว์เซอร์บล็อกหน้าต่าง PDF กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง','error');return;}
    printWindow.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>คำขอเอกสาร-${esc(row.id)}</title><style>@page{size:A4;margin:20mm}body{font-family:Arial,sans-serif;color:#18283d;padding:12px;line-height:1.65}h1{text-align:center;font-size:22px;margin:0 0 24px}.meta{color:#64748b;text-align:center;margin-bottom:24px}.row{padding:10px 0;border-bottom:1px solid #d7dee8}.label{display:inline-block;width:180px;color:#53657d}.signature{display:flex;justify-content:space-between;gap:35px;margin-top:65px}.signbox{width:48%;text-align:center;border-top:1px solid #334155;padding-top:8px}.stamp{height:105px;width:145px;margin:20px 0 0 auto;border:1px dashed #98a4b5;display:grid;place-items:center;color:#64748b}small{color:#64748b}</style></head><body><h1>ใบอนุมัติคำขอเอกสาร</h1><div class="meta">สำหรับนำไปประทับตราบริษัท</div><div class="row"><span class="label">ชื่อพนักงาน</span>${esc(employeeRow?.full_name||'—')}</div><div class="row"><span class="label">รหัสพนักงาน / แผนก</span>${esc(employeeRow?.employee_code||'—')} / ${esc(departments.find(item=>item.id===employeeRow?.department_id)?.name||'—')}</div><div class="row"><span class="label">ประเภทเอกสาร</span>${esc(fields.documentType||'เอกสารบริษัท')}</div><div class="row"><span class="label">จำนวนฉบับ</span>${esc(fields.documentCopies||'1')} ฉบับ</div><div class="row"><span class="label">วันที่ต้องการ</span>${esc(fields.neededBy?dateText(fields.neededBy):'—')}</div><div class="row"><span class="label">รายละเอียดเพิ่มเติม</span>${esc(row.details||'—')}</div><div class="row"><span class="label">สถานะ</span>อนุมัติแล้ว · ${dateText(String(row.reviewed_at||'').slice(0,10))}</div><div class="signature"><div class="signbox">${esc(fields.hrManagerSignature)}<br><small>ผู้จัดการแผนกทรัพยากรบุคคล</small></div><div class="signbox">ผู้มีอำนาจลงนาม<br><small>ประทับตราบริษัท</small></div></div><div class="stamp">พื้นที่ประทับตราบริษัท</div><script>window.onload=()=>window.print();</script></body></html>`);printWindow.document.close();
  }

  async function readApprovalFiles(fileList,maxFiles=4) {
    const files=[...fileList];
    if(files.length>maxFiles||files.some(file=>!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)))throw new Error(`แนบได้สูงสุด ${maxFiles} ไฟล์ เฉพาะ PDF, PNG, JPG หรือ WebP`);
    const size=files.reduce((total,file)=>total+file.size,0); if(size>2*1024*1024)throw new Error('ไฟล์แนบรวมต้องไม่เกิน 2 MB');
    return Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,type:file.type,data:reader.result});reader.onerror=()=>reject(new Error('อ่านไฟล์แนบไม่สำเร็จ'));reader.readAsDataURL(file);}))); 
  }

  async function submitApprovalRequest(event) {
    event.preventDefault(); if(loading||!employee?.id)return;
    const form=event.currentTarget,type=form.querySelector('#sbApprovalType').value,fields={};
    form.querySelectorAll('[name]').forEach(input=>{fields[input.name]=input.value;});
    if(type==='document'&&(!documentTypes.includes(fields.documentType)||!fields.neededBy||fields.neededBy<addBusinessDays(bangkokDate(),3)||!Number.isInteger(Number(fields.documentCopies))||Number(fields.documentCopies)<1||Number(fields.documentCopies)>20)){showMessage('#sbApprovalMessage','เลือกประเภทเอกสาร จำนวนฉบับ และวันที่ต้องการ โดยแจ้งล่วงหน้าอย่างน้อย 3 วันทำการ','error');return;}
    if(type==='document'&&fields.documentType===documentTypes[3]&&!form.querySelector('#sbApprovalDetails').value.trim()){showMessage('#sbApprovalMessage','กรุณาระบุวันทำงานวันสุดท้ายในรายละเอียดเพิ่มเติม','error');return;}
    if(['ot','ot_workday','ot_holiday','holiday_work'].includes(type)){if(!fields.date||!fields.startTime||!fields.endTime||fields.startTime===fields.endTime){showMessage('#sbApprovalMessage','กรุณาระบุวันที่ เวลาเริ่ม และเวลาสิ้นสุดให้ครบ','error');return;}const [sh,sm]=fields.startTime.split(':').map(Number),[eh,em]=fields.endTime.split(':').map(Number);let minutes=eh*60+em-(sh*60+sm);if(minutes<0)minutes+=1440;if(minutes<=0||minutes>18*60){showMessage('#sbApprovalMessage','ตรวจสอบช่วงเวลา OT (สูงสุด 18 ชั่วโมงต่อคำขอ)','error');return;}}
    if(['outside_work','time_certification'].includes(type)&&(!fields.date||!fields.workLocation||!fields.workStartTime||!fields.workEndTime||!fields.workAssignment||fields.workEndTime<=fields.workStartTime)){showMessage('#sbApprovalMessage','กรุณาระบุวันที่ สถานที่ เวลาเริ่ม–เลิก และภารกิจให้ครบ โดยเวลาเลิกต้องอยู่หลังเวลาเริ่ม','error');return;}
    if(type==='time_adjust'&&!fields.requestedCheckIn&&!fields.requestedCheckOut){showMessage('#sbApprovalMessage','ระบุเวลาเข้าใหม่หรือเวลาออกใหม่อย่างน้อยหนึ่งรายการ','error');return;}
    if(type==='offday_change'){const problem=WorkTimeHR.swapProblem(scheduleRequests,employee.id,fields.offDate,fields.workDate,date=>connectedWeeklyOff(employee.id,date));if(problem){showMessage('#sbApprovalMessage',problem,'error');return;}fields.effectiveMonth=fields.offDate.slice(0,7);}
    if(type==='special_earning')fields.calculatedAmount=(Number(fields.earningBase)||0)*(Number(fields.earningRate)||0)/100;
    setLoading(true);
    try {
      const attachments=await readApprovalFiles(form.querySelector('#sbApprovalFiles').files,type==='document'?3:4);
      const {data,error}=await client.from('approval_requests').insert({company_id:profile.company_id,employee_id:employee.id,request_type:type,fields,details:form.querySelector('#sbApprovalDetails').value.trim(),attachments,status:'pending'}).select('id').single();
      if(error)throw error;
      void sendRequestPush('approval_requests','created',data?.id);
      await reloadData();renderApprovalsView(root.querySelector('#sbView'),activeView==='documents'?'document':'all');showMessage('#sbGlobalMessage','ส่งคำขอแล้ว','success');
    } catch(error) { showMessage('#sbApprovalMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function bindApprovalDecisions(container) {
    container.querySelectorAll('[data-request-pdf],[data-request-print]').forEach(button=>button.addEventListener('click',()=>{const row=approvalRequests.find(r=>r.id===(button.dataset.requestPdf||button.dataset.requestPrint));if(row)printConnectedRequest(row,false,!!button.dataset.requestPdf);}));
    container.querySelectorAll('[data-document-pdf]').forEach(button=>button.addEventListener('click',()=>{const row=approvalRequests.find(item=>item.id===button.dataset.documentPdf);if(row?.request_type==='document'&&row.status==='approved')printApprovedDocumentPdf(row);}));
    container.querySelectorAll('[data-approval-approve],[data-approval-reject]').forEach(button=>button.addEventListener('click',async()=>{
      if(!roleIsHr(profile)||loading)return;
      const approved=button.hasAttribute('data-approval-approve'),id=button.dataset.approvalApprove||button.dataset.approvalReject;
      const request=approvalRequests.find(item=>item.id===id),signature=approved&&request?.request_type==='document'?button.closest('tr')?.querySelector('[data-approval-signature]')?.value?.trim():'';
      if(approved&&request?.request_type==='shift_change'&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(request.fields?.effectiveMonth||'')||!shifts.some(x=>x.id===request.fields?.requestedShift&&x.active))){showMessage('#sbGlobalMessage','คำขอเดิมระบุกะไม่ครบ กรุณาให้พนักงานยื่นใหม่','error');return;}if(approved&&request?.request_type==='offday_change'&&(!request.fields?.offDate||!request.fields?.workDate)){showMessage('#sbGlobalMessage','คำขอเดิมไม่มีวันที่สลับ กรุณาให้พนักงานยื่นใหม่','error');return;}if(approved&&request?.request_type==='offday_change'){const f=request.fields||{},problem=WorkTimeHR.swapProblem(scheduleRequests.filter(x=>x.id!==id),request.employee_id,f.offDate,f.workDate,date=>connectedWeeklyOff(request.employee_id,date));if(problem){showMessage('#sbGlobalMessage',problem,'error');return;}}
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
    if(!hr){view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">ข่าวสารจากบริษัท</div><h1>ประกาศ</h1><p>ประกาศที่กำลังเผยแพร่ให้พนักงาน</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▣</div></section><div class="sb-announcement-cards">${items.map(item=>`<article class="sb-card sb-announcement-card">${/^https?:\/\//i.test(item.image_url||'')?`<img class="sb-announcement-image" src="${esc(item.image_url)}" alt="ภาพประกอบประกาศ ${esc(item.title)}">`:''}<div class="sb-announcement-meta">เผยแพร่ ${dateText(String(item.display_start).slice(0,10))}${item.related_start?` · กิจกรรม ${dateText(item.related_start)}${item.related_end&&item.related_end!==item.related_start?` – ${dateText(item.related_end)}`:''}${item.related_start_time?` เวลา ${esc(String(item.related_start_time).slice(0,5))}${item.related_end_time?`–${esc(String(item.related_end_time).slice(0,5))}`:''}`:''}`:''}</div><h2>${esc(item.title)}</h2><p class="sb-announcement-content">${esc(item.content).replace(/\n/g,'<br>')}</p>${renderAnnouncementFiles(item.attachments)}</article>`).join('')||'<section class="sb-card sb-empty">ขณะนี้ไม่มีประกาศ</section>'}</div>`;return;}
    const edited=announcements.find(item=>item.id===editingAnnouncementId);
    const publishedCount=announcements.filter(item=>item.status==='published').length,draftCount=announcements.length-publishedCount;
    view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">ข่าวสารของบริษัท</div><h1>จัดการประกาศ</h1><p>สร้างกำหนดเวลาเผยแพร่ และจัดการประกาศที่พนักงานเห็น</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▣</div></section><div class="sb-leave-summary"><article><span>ประกาศทั้งหมด</span><b>${announcements.length}</b></article><article><span>เผยแพร่แล้ว</span><b>${publishedCount}</b></article><article><span>ฉบับร่าง</span><b>${draftCount}</b></article><article><span>กำลังเผยแพร่</span><b>${items.length}</b></article></div><div class="sb-announcement-admin-grid"><section class="sb-card"><div class="sb-card-heading"><h2>${edited?'แก้ไขประกาศ':'สร้างประกาศ'}</h2>${edited?'<button class="sb-button secondary" type="button" id="sbAnnouncementCancelEdit">ยกเลิกแก้ไข</button>':''}</div><form class="sb-form" id="sbAnnouncementForm"><label for="sbAnnouncementTitle">หัวข้อ</label><input class="sb-input" id="sbAnnouncementTitle" maxlength="200" required value="${esc(edited?.title||'')}"><label for="sbAnnouncementContent">เนื้อหา</label><textarea class="sb-input" id="sbAnnouncementContent" maxlength="12000" rows="5" required>${esc(edited?.content||'')}</textarea><label for="sbAnnouncementImage">URL ภาพประกอบ (ถ้ามี)</label><input class="sb-input" id="sbAnnouncementImage" type="url" value="${esc(edited?.image_url||'')}"><div class="sb-form-grid"><div><label for="sbAnnouncementStart">เริ่มแสดง</label><input class="sb-input" id="sbAnnouncementStart" type="datetime-local" required value="${toLocalInput(edited?.display_start)}"></div><div><label for="sbAnnouncementEnd">สิ้นสุดการแสดง</label><input class="sb-input" id="sbAnnouncementEnd" type="datetime-local" required value="${toLocalInput(edited?.display_end)}"></div><div><label for="sbRelatedStart">วันที่เกี่ยวข้อง</label><input class="sb-input" id="sbRelatedStart" type="date" value="${esc(edited?.related_start||'')}"></div><div><label for="sbRelatedEnd">ถึงวันที่</label><input class="sb-input" id="sbRelatedEnd" type="date" value="${esc(edited?.related_end||'')}"></div><div><label for="sbRelatedStartTime">เวลาเริ่มกิจกรรม</label><input class="sb-input" id="sbRelatedStartTime" type="time" value="${esc(String(edited?.related_start_time||'').slice(0,5))}"></div><div><label for="sbRelatedEndTime">เวลาสิ้นสุดกิจกรรม</label><input class="sb-input" id="sbRelatedEndTime" type="time" value="${esc(String(edited?.related_end_time||'').slice(0,5))}"></div></div><label for="sbAnnouncementFiles">ไฟล์แนบเพิ่ม (ไม่เกิน 3 ไฟล์, 2 MB รวม)</label><input class="sb-input" id="sbAnnouncementFiles" type="file" accept=".pdf,image/png,image/jpeg,image/webp" multiple>${edited?.attachments?.length?`<div class="sb-subtle">มีไฟล์แนบเดิม ${edited.attachments.length} ไฟล์ และเก็บไว้เมื่อบันทึก</div>`:''}<label class="sb-announcement-publish-toggle"><input id="sbAnnouncementPublished" type="checkbox" ${edited?.status==='published'?'checked':''}> เผยแพร่ให้พนักงานเห็นตามช่วงเวลาที่กำหนด</label><div id="sbAnnouncementMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${edited?'บันทึกประกาศ':'สร้างประกาศ'}</button></form></section><section class="sb-card"><div class="sb-announcement-list-head"><div><h2>รายการประกาศ</h2><p>จัดการฉบับร่างและประกาศที่เผยแพร่แล้ว</p></div><span id="sbAnnouncementCount" class="sb-result-count">${announcements.length} รายการ</span></div><div class="sb-announcement-filters"><label>ค้นหาประกาศ<input class="sb-input" id="sbAnnouncementSearch" type="search" placeholder="พิมพ์หัวข้อ"></label><label>สถานะ<select class="sb-input" id="sbAnnouncementFilter"><option value="all">ทั้งหมด</option><option value="published">เผยแพร่แล้ว</option><option value="draft">ฉบับร่าง</option></select></label></div><div id="sbAnnouncementList" class="sb-announcement-admin-list"></div><div class="sb-empty" id="sbAnnouncementEmpty" hidden>ไม่พบประกาศตามเงื่อนไข</div></section></div>`;
    view.querySelector('#sbAnnouncementForm').addEventListener('submit',saveAnnouncement);
    view.querySelector('#sbAnnouncementCancelEdit')?.addEventListener('click',()=>{editingAnnouncementId='';renderAnnouncementsView(view);});
    const search=view.querySelector('#sbAnnouncementSearch'),filter=view.querySelector('#sbAnnouncementFilter'),list=view.querySelector('#sbAnnouncementList');
    const draw=()=>{
      const term=search.value.trim().toLocaleLowerCase('th'),visible=announcements.filter(item=>(filter.value==='all'||item.status===filter.value)&&(!term||item.title.toLocaleLowerCase('th').includes(term))).sort((a,b)=>String(b.display_start||'').localeCompare(String(a.display_start||'')));
      view.querySelector('#sbAnnouncementCount').textContent=`${visible.length} รายการ`;view.querySelector('#sbAnnouncementEmpty').hidden=visible.length>0;
      list.innerHTML=visible.map(item=>`<article class="sb-announcement-admin-card"><div class="sb-announcement-admin-card-top"><span class="sb-pill ${item.status==='published'?'approved':'pending'}">${item.status==='published'?'เผยแพร่':'ฉบับร่าง'}</span><small>${dateText(String(item.display_start).slice(0,10))} – ${dateText(String(item.display_end).slice(0,10))}</small></div><h3>${esc(item.title)}</h3><p>${esc(item.content).slice(0,180)}${item.content.length>180?'…':''}</p>${item.related_start?`<small class="sb-subtle">กิจกรรม ${dateText(item.related_start)}${item.related_end&&item.related_end!==item.related_start?` – ${dateText(item.related_end)}`:''}</small>`:''}<div class="sb-announcement-admin-actions"><button class="sb-button secondary" data-announcement-edit="${esc(item.id)}">แก้ไข</button><button class="sb-button danger" data-announcement-delete="${esc(item.id)}">ลบ</button></div></article>`).join('');
      list.querySelectorAll('[data-announcement-edit]').forEach(button=>button.addEventListener('click',()=>{editingAnnouncementId=button.dataset.announcementEdit;renderAnnouncementsView(view);}));
      list.querySelectorAll('[data-announcement-delete]').forEach(button=>button.addEventListener('click',()=>deleteAnnouncement(button.dataset.announcementDelete)));
    };
    search.addEventListener('input',draw);filter.addEventListener('change',draw);draw();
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
    const employeeTypeLabels={permanent:'พนักงานประจำ',part_time:'พาร์ทไทม์',intern:'ฝึกงาน',contractor:'สัญญาจ้าง'};
    view.innerHTML=`<section class="sb-team-heading"><div><div class="sb-dashboard-eyebrow">ข้อมูลบุคลากร</div><h1>จัดการพนักงาน</h1><p>ค้นหาและกรองรายชื่อ พร้อมแก้ไขข้อมูลพื้นฐานของพนักงาน</p></div><span class="sb-team-heading-count"><b>${employees.length}</b> คน</span></section><div class="sb-team-layout">${employeeExtrasAvailable?`<section class="sb-card sb-team-form-card"><div class="sb-card-heading"><h2>${edited?'แก้ไขพนักงาน':'เพิ่มพนักงาน'}</h2>${edited?'<button class="sb-button secondary" type="button" id="sbEmployeeCancelEdit">ยกเลิกแก้ไข</button>':''}</div><form id="sbEmployeeForm"><div class="sb-form-grid"><div><label for="sbEmployeeCode">รหัสพนักงาน</label><input class="sb-input" id="sbEmployeeCode" maxlength="40" required value="${esc(edited?.employee_code||'')}"></div><div><label for="sbEmployeeName">ชื่อ-นามสกุล</label><input class="sb-input" id="sbEmployeeName" maxlength="160" required value="${esc(edited?.full_name||'')}"></div><div><label for="sbEmployeeNickname">ชื่อเล่น</label><input class="sb-input" id="sbEmployeeNickname" maxlength="80" value="${esc(edited?.nickname||'')}"></div><div><label for="sbEmployeeAge">อายุ</label><input class="sb-input" id="sbEmployeeAge" type="number" min="18" max="80" value="${esc(edited?.age||'')}"></div><div><label for="sbEmployeeDepartment">แผนก</label><select class="sb-input" id="sbEmployeeDepartment"><option value="">ไม่ระบุ</option>${departments.map(department=>`<option value="${esc(department.id)}" ${edited?.department_id===department.id?'selected':''}>${esc(department.name)}</option>`).join('')}</select></div><div><label for="sbEmployeePosition">ตำแหน่ง</label><input class="sb-input" id="sbEmployeePosition" maxlength="120" value="${esc(edited?.position||'')}"></div><div><label for="sbEmployeeType">ประเภท</label><select class="sb-input" id="sbEmployeeType">${Object.entries(employeeTypeLabels).map(([value,label])=>`<option value="${value}" ${edited?.employee_type===value?'selected':''}>${label}</option>`).join('')}</select></div><div><label for="sbEmployeeStart">วันเริ่มงาน</label><input class="sb-input" id="sbEmployeeStart" type="date" value="${esc(edited?.start_date||'')}"></div><div><label for="sbEmployeeSalary">เงินเดือนพื้นฐาน (บาท)</label><input class="sb-input" id="sbEmployeeSalary" type="number" min="0" step="0.01" value="${esc(edited?.monthly_salary??'')}"></div><div><label for="sbEmployeeStatus">สถานะ</label><select class="sb-input" id="sbEmployeeStatus"><option value="active" ${edited?.status==='active'?'selected':''}>ปฏิบัติงาน</option><option value="inactive" ${edited?.status==='inactive'?'selected':''}>ไม่ปฏิบัติงาน</option></select></div><div><label for="sbEmployeeWorkMode">รูปแบบงาน</label><input class="sb-input" id="sbEmployeeWorkMode" value="${esc(edited?.work_mode||'สำนักงาน')}"></div><div><label for="sbEmployeeShiftName">ชื่อกะอ้างอิง</label><input class="sb-input" id="sbEmployeeShiftName" value="${esc(edited?.shift_name||'')}"></div><div><label for="sbEmployeeWorkStart">เริ่มงานมาตรฐาน</label><input class="sb-input" id="sbEmployeeWorkStart" type="time" value="${esc(String(edited?.work_start||'').slice(0,5))}"></div><div><label for="sbEmployeeWorkEnd">เลิกงานมาตรฐาน</label><input class="sb-input" id="sbEmployeeWorkEnd" type="time" value="${esc(String(edited?.work_end||'').slice(0,5))}"></div></div><div id="sbEmployeeMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">${edited?'บันทึกการแก้ไข':'เพิ่มพนักงาน'}</button></form></section>`:`<section class="sb-card sb-team-form-card"><h2>จัดการพนักงาน</h2><div class="sb-status error">เพิ่มและแก้ไขข้อมูลไม่ได้จนกว่าจะติดตั้ง migration 202611140002_worktime_modules.sql</div></section>`}<section class="sb-card sb-team-directory"><div class="sb-team-directory-head"><div><h2>รายชื่อพนักงาน</h2><p>เลือกตัวกรองเพื่อค้นหารายชื่อในระบบ</p></div><span id="sbEmployeeCount" class="sb-result-count">${employees.length} คน</span></div><div class="sb-team-filters"><label>ค้นหา<input class="sb-input" id="sbEmployeeSearch" type="search" placeholder="ชื่อ รหัส แผนก หรือตำแหน่ง"></label><label>แผนก<select class="sb-input" id="sbEmployeeDepartmentFilter"><option value="">ทุกแผนก</option>${departments.map(department=>`<option value="${esc(department.id)}">${esc(department.name)}</option>`).join('')}</select></label><label>ประเภทพนักงาน<select class="sb-input" id="sbEmployeeTypeFilter"><option value="">ทุกประเภท</option>${Object.entries(employeeTypeLabels).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label><label>สถานะ<select class="sb-input" id="sbEmployeeStatusFilter"><option value="">ทุกสถานะ</option><option value="active">ปฏิบัติงาน</option><option value="inactive">ไม่ปฏิบัติงาน</option></select></label><button class="sb-button secondary" id="sbEmployeeClearFilters" type="button">ล้างตัวกรอง</button></div><div id="sbEmployeeCards" class="sb-team-cards"></div><div class="sb-empty" id="sbEmployeeEmpty" hidden>ไม่พบพนักงานตามเงื่อนไขที่เลือก</div><p class="sb-footer-note">การสร้างบัญชีเข้าสู่ระบบและผูกบัญชีกับพนักงานยังต้องทำโดยผู้ดูแล Supabase</p></section></div>`;
    const search=view.querySelector('#sbEmployeeSearch'),department=view.querySelector('#sbEmployeeDepartmentFilter'),type=view.querySelector('#sbEmployeeTypeFilter'),status=view.querySelector('#sbEmployeeStatusFilter'),cards=view.querySelector('#sbEmployeeCards');
    const draw=()=>{
      const term=search.value.trim().toLocaleLowerCase('th'),list=employees.filter(person=>{
        const text=[person.full_name,person.nickname,person.employee_code,person.department_name,person.position].join(' ').toLocaleLowerCase('th');
        return (!term||text.includes(term))&&(!department.value||person.department_id===department.value)&&(!type.value||person.employee_type===type.value)&&(!status.value||person.status===status.value);
      });
      view.querySelector('#sbEmployeeCount').textContent=`${list.length} คน`;
      cards.innerHTML=list.map(person=>{
        const row=attendance.find(item=>item.employee_id===person.id&&item.work_date===today),workState=row?(row.clock_out_at?'ออกงานแล้ว':`เข้างาน ${timeText(row.clock_in_at)}`):'ยังไม่มีรายการลงเวลาวันนี้';
        return `<article class="sb-team-person-card"><div class="sb-team-person-top"><span class="sb-team-code">${esc(person.employee_code||'ไม่มีรหัส')}</span><span class="sb-pill ${person.status==='active'?'approved':'cancelled'}">${person.status==='active'?'ปฏิบัติงาน':'ไม่ปฏิบัติงาน'}</span></div><h3>${esc(person.full_name)}</h3>${person.nickname?`<small class="sb-team-nickname">ชื่อเล่น ${esc(person.nickname)}</small>`:''}<dl><div><dt>แผนก</dt><dd>${esc(person.department_name||'ไม่ระบุ')}</dd></div><div><dt>ตำแหน่ง</dt><dd>${esc(person.position||'ไม่ระบุ')}</dd></div><div><dt>ประเภท</dt><dd>${esc(employeeTypeLabels[person.employee_type]||person.employee_type||'ไม่ระบุ')}</dd></div><div><dt>วันเริ่มงาน</dt><dd>${person.start_date?dateText(person.start_date):'ไม่ระบุ'}</dd></div><div><dt>ลงเวลาวันนี้</dt><dd>${esc(workState)}</dd></div></dl>${roleIsHr(profile)&&person.monthly_salary!=null?`<div class="sb-team-salary"><span>เงินเดือนพื้นฐาน</span><b>${currency(person.monthly_salary)}</b></div>`:''}${employeeExtrasAvailable?`<button class="sb-button secondary sb-team-edit" type="button" data-employee-edit="${esc(person.id)}">แก้ไขข้อมูลพนักงาน</button>`:''}</article>`;
      }).join('');
      view.querySelector('#sbEmployeeEmpty').hidden=list.length>0;
    };
    [search,department,type,status].forEach(control=>control.addEventListener(control===search?'input':'change',draw));
    view.querySelector('#sbEmployeeClearFilters').addEventListener('click',()=>{search.value='';department.value='';type.value='';status.value='';draw();});
    view.querySelector('#sbEmployeeForm')?.addEventListener('submit',saveEmployee);
    view.querySelector('#sbEmployeeCancelEdit')?.addEventListener('click',()=>{editingEmployeeId='';renderTeamView(view);});
    view.querySelectorAll('[data-employee-edit]').forEach(button=>button.addEventListener('click',()=>{editingEmployeeId=button.dataset.employeeEdit;renderTeamView(view);}));
    draw();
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
    if(roleIsHr(profile)){
      const previousSearch=view.querySelector('#sbHistorySearch')?.value||'',term=previousSearch.trim().toLocaleLowerCase('th'),visible=rows.filter(row=>{const person=employees.find(item=>item.id===row.employee_id),text=[person?.full_name,person?.employee_code,person?.department_name].join(' ').toLocaleLowerCase('th');return !term||text.includes(term);});
      view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">การลงเวลาของทีม</div><h1>ประวัติการลงเวลา</h1><p>ตรวจสอบรายการตามช่วงวันที่ และแก้เวลาที่คลาดเคลื่อนพร้อมบันทึกเหตุผล</p></div><div class="sb-leave-heading-mark" aria-hidden="true">◷</div></section><section class="sb-card"><div class="sb-history-controls"><label>ตั้งแต่วันที่<input class="sb-input" id="sbHistoryStart" type="date" value="${esc(start)}"></label><label>ถึงวันที่<input class="sb-input" id="sbHistoryEnd" type="date" value="${esc(end)}"></label><label>ค้นหาพนักงาน<input class="sb-input" id="sbHistorySearch" type="search" value="${esc(previousSearch)}" placeholder="ชื่อ รหัส หรือแผนก"></label><div class="sb-history-count">แสดง <b>${visible.length}</b> รายการ</div></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>รหัสพนักงาน</th><th>พนักงาน</th><th>แผนก</th><th>เวลาเข้า</th><th>เวลาออก</th><th>การแก้ไข</th></tr></thead><tbody>${visible.map(row=>{const person=employees.find(item=>item.id===row.employee_id);return `<tr><td>${dateText(row.work_date)}</td><td>${esc(person?.employee_code||'—')}</td><td>${esc(person?.full_name||'พนักงาน')}</td><td>${esc(person?.department_name||'—')}</td><td>${timeText(row.clock_in_at)}</td><td>${timeText(row.clock_out_at)}</td><td><button type="button" class="sb-button secondary" data-attendance-edit="${esc(row.id)}">แก้ไขเวลา</button></td></tr>`;}).join('')||'<tr><td colspan="7" class="sb-empty">ไม่พบรายการลงเวลาตามเงื่อนไข</td></tr>'}</tbody></table></div></section><dialog class="sb-attendance-dialog" id="sbAttendanceEditDialog"><form id="sbAttendanceEditForm"><h2>แก้ไขเวลาลงงาน</h2><p id="sbAttendanceEditPerson" class="sb-subtle"></p><input type="hidden" name="id"><label>เวลาเข้า<input class="sb-input" name="clockIn" type="datetime-local" required></label><label>เวลาออก (เว้นว่างหากยังไม่ออก)<input class="sb-input" name="clockOut" type="datetime-local"></label><label>เหตุผลที่แก้ไข<textarea class="sb-input" name="reason" maxlength="1000" rows="3" required></textarea></label><div class="sb-dialog-actions"><button type="button" class="sb-button secondary" id="sbAttendanceEditCancel">ยกเลิก</button><button type="submit" class="sb-button">บันทึกการแก้ไข</button></div></form></dialog>`;
      view.querySelectorAll('#sbHistoryStart,#sbHistoryEnd').forEach(input=>input.addEventListener('change',()=>renderHistoryView(view)));
      view.querySelector('#sbHistorySearch').addEventListener('input',()=>renderHistoryView(view));
      const dialog=view.querySelector('#sbAttendanceEditDialog'),form=view.querySelector('#sbAttendanceEditForm');
      view.querySelectorAll('[data-attendance-edit]').forEach(button=>button.addEventListener('click',()=>{
        const row=attendance.find(item=>item.id===button.dataset.attendanceEdit),person=employees.find(item=>item.id===row?.employee_id);
        if(!row)return;
        form.elements.id.value=row.id;form.elements.clockIn.value=toLocalInput(row.clock_in_at);form.elements.clockOut.value=toLocalInput(row.clock_out_at);form.elements.reason.value='';
        view.querySelector('#sbAttendanceEditPerson').textContent=`${person?.full_name||'พนักงาน'} · ${person?.employee_code||''} · ${dateText(row.work_date)}`;
        dialog.showModal();
      }));
      view.querySelector('#sbAttendanceEditCancel').addEventListener('click',()=>dialog.close());
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(loading)return;
        const clockIn=form.elements.clockIn.value,clockOut=form.elements.clockOut.value,reason=form.elements.reason.value.trim();
        if(!clockIn||!reason||(clockOut&&new Date(clockOut)<new Date(clockIn))){showMessage('#sbGlobalMessage','กรุณาตรวจสอบเวลาเข้า เวลาออก และเหตุผลการแก้ไข','error');return;}
        setLoading(true);
        try{const {error}=await client.rpc('hr_adjust_attendance',{p_attendance_id:form.elements.id.value,p_clock_in_at:new Date(clockIn).toISOString(),p_clock_out_at:clockOut?new Date(clockOut).toISOString():null,p_reason:reason});if(error)throw error;dialog.close();await reloadData();renderHistoryView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','แก้ไขเวลาและบันทึกเหตุผลแล้ว','success');}
        catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
        finally{setLoading(false);}
      });
      return;
    }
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
    const legacy=document.createElement('details');legacy.className='wt-legacy-leaves';
    const summary=document.createElement('summary');summary.textContent='คำขอลาและการพิจารณา';
    legacy.append(summary,...view.childNodes);view.append(legacy);
    renderConnectedRoster(view,selected);
    view.insertAdjacentHTML('afterbegin',`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">ตารางงานและวันลา</div><h1>${hr?'ปฏิทินวันลาและกะพนักงาน':'ตารางวันหยุดแผนก'}</h1><p>${selected} · ${hr?'ดูตารางงานและคำขอลาของบริษัท':'ดูตารางงานของแผนกจากข้อมูลที่เปิดเผยได้'}</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▦</div></section><div class="sb-shift-summary"><article><span>รายการลาเดือนนี้</span><b>${monthRows.length}</b></article><article><span>รอพิจารณา</span><b>${monthRows.filter(row=>row.status==='pending').length}</b></article><article><span>พนักงานในปฏิทิน</span><b>${new Set(monthRows.map(row=>row.employee_id)).size}</b></article></div>`);
    view.querySelector('#sbCalendarMonth').addEventListener('change',()=>renderCalendarView(view));
    view.querySelector('#sbCalendarExportPdf')?.addEventListener('click',()=>{
      const rows=monthRows.map(r=>[r.employee_name||employees.find(p=>p.id===r.employee_id)?.full_name||'พนักงาน',r.leave_type+' · '+r.start_date+' – '+r.end_date+' · '+statusTh(r.status)]);
      WorkTimeHR.downloadPdf('รายการวันลา · '+selected,rows,'รายการวันลา_'+selected,true);
    });
    bindLeaveDecisions(view);
  }

  function connectedPayrollItems() {
    return compensation.flatMap(row=>(row.payroll_adjustments||[]).map(item=>({...item,employeeId:row.employee_id})));
  }

  async function saveConnectedPayrollItems(next,employeeIds,view) {
    if(!roleIsHr(profile))throw Error('เฉพาะ HR ที่จัดการรายการได้');
    if(!compensation.some(row=>Object.hasOwn(row,'payroll_adjustments')))throw Error('กรุณาติดตั้ง migration 202611260001_payroll_adjustment_items.sql ก่อนบันทึก');
    let completed=0;
    setLoading(true);
    try {
      for(const employeeId of employeeIds){
        const current=compensation.find(row=>row.employee_id===employeeId);
        if(!current)throw Error('กรุณาบันทึกข้อมูลเงินเดือนพนักงานก่อน');
        const items=next.filter(item=>item.employeeId===employeeId),updated=new Date().toISOString();
        let query=client.from('employee_compensation').update({payroll_adjustments:items,updated_at:updated}).eq('employee_id',employeeId);
        if(current.updated_at)query=query.eq('updated_at',current.updated_at);
        const {data,error}=await query.select('employee_id,updated_at,payroll_adjustments').maybeSingle();
        if(error)throw error;
        if(!data)throw Error('ข้อมูลเงินเดือนเปลี่ยนแปลงแล้ว กรุณาโหลดข้อมูลใหม่');
        compensation=compensation.map(row=>row.employee_id===employeeId?{...row,...data}:row);
        completed++;
      }
    } catch(error) {
      const message=(completed?'บันทึกแล้ว '+completed+' คน กรุณาตรวจสอบก่อนนำเข้าซ้ำ · ':'')+(error.message||'บันทึกไม่สำเร็จ');
      try{await reloadData();renderPayrollView(view);}catch{}
      showMessage('#sbGlobalMessage',message,'error');
      throw Error(message);
    } finally {setLoading(false);}
  }

  function payrollSlipDetails(row) {
    const adjustments=row.adjustments||[],special=row.special_earnings||[];
    const totals=WorkTimePayroll.totals(row.base_salary,special,adjustments);
    return '<details><summary>รายละเอียดสลิป</summary><div>เงินเดือนพื้นฐาน '+currency(row.base_salary)+'</div>'+
      special.map(item=>'<div>'+esc(item.type||'เงินได้พิเศษ')+' · '+currency(item.amount)+'</div>').join('')+
      adjustments.map(item=>'<div>'+esc(item.label)+' · '+(item.category==='deduction'?'− ':'')+currency(item.amount)+'</div>').join('')+
      '<div>รวมเงินหัก '+currency(totals.deductions)+'</div><div>ยอดสุทธิ '+currency(Number(row.gross_income)-totals.deductions)+'</div></details>';
  }

  function renderPayrollView(view) {
    if(!payrollAvailable){view.innerHTML='<section class="sb-card"><h2>สลิปเงินเดือน</h2><div class="sb-status error">ตารางเงินเดือนยังไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const hr=roleIsHr(profile),names=new Map(employees.map(person=>[person.id,person]));
    view.innerHTML=`<div class="sb-grid">${hr?`<section class="sb-card"><h2>ออกสลิปเงินเดือน</h2><form id="sbPayrollForm"><label for="sbPayrollEmployee">พนักงาน</label><select class="sb-input" id="sbPayrollEmployee" required>${employees.filter(person=>person.status==='active').map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select><label for="sbPayrollPeriod">รอบเดือน</label><input class="sb-input" id="sbPayrollPeriod" type="month" value="${bangkokDate().slice(0,7)}" required><div id="sbPayrollPreview" class="sb-status"></div><button class="sb-button" type="submit">ออกและบันทึกสลิป</button></form></section><section class="sb-card sb-wide" id="sbPayrollAdjustments"></section>`:''
    }<section class="sb-card ${hr?'sb-wide':''}"><div class="sb-card-heading"><h2>${hr?'สลิปที่ออกแล้ว':'สลิปของฉัน'}</h2><div class="sb-action-row"><button class="sb-button secondary" type="button" id="sbPayrollExport">ส่งออก CSV</button><button class="sb-button secondary" type="button" id="sbPayrollPrint">พิมพ์</button></div></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>รอบเดือน</th><th>พนักงาน</th><th>รายได้ก่อนหัก</th><th>ยอดสุทธิ</th><th>ออกเมื่อ</th></tr></thead><tbody>${payrollRecords.map(row=>{const deductions=WorkTimePayroll.totals(0,[],row.adjustments||[]).deductions;return `<tr><td>${esc(String(row.pay_period).slice(0,7))} · ฉบับ ${row.version}</td><td>${esc(names.get(row.employee_id)?.full_name||'ฉัน')}</td><td>${currency(row.gross_income)}</td><td><b>${currency(Number(row.gross_income)-deductions)}</b>${payrollSlipDetails(row)}</td><td>${dateText(String(row.created_at).slice(0,10))}</td></tr>`;}).join('')||'<tr><td colspan="5" class="sb-empty">ยังไม่มีสลิป</td></tr>'}</tbody></table></div></section></div>`;
    const latestPayPeriod=payrollRecords.map(row=>String(row.pay_period).slice(0,7)).sort().at(-1)||'ยังไม่มีสลิป';
    view.insertAdjacentHTML('afterbegin',hr?`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">เงินเดือนและเอกสารพนักงาน</div><h1>จัดการเงินเดือน</h1><p>นำเข้ารายการ ออกสลิป และตรวจสอบประวัติการจ่าย</p></div><div class="sb-leave-heading-mark" aria-hidden="true">฿</div></section><div class="sb-payroll-summary"><article><span>สลิปที่บันทึก</span><b>${payrollRecords.length}</b></article><article><span>พนักงานที่มีสลิป</span><b>${new Set(payrollRecords.map(row=>row.employee_id)).size}</b></article><article><span>รอบล่าสุด</span><b>${esc(latestPayPeriod)}</b></article></div>`:`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">เอกสารเงินเดือน</div><h1>สลิปเงินเดือนของฉัน</h1><p>ดู ดาวน์โหลด หรือพิมพ์สลิปที่บริษัทออกให้</p></div><div class="sb-leave-heading-mark" aria-hidden="true">฿</div></section>`);
    if(hr){
      const panel=document.createElement('section');panel.className='sb-card sb-wide wt-import-panel';view.firstElementChild.prepend(panel);
      mountConnectedPayrollImport(panel,view);
    }
    view.querySelector('#sbPayrollExport')?.addEventListener('click',()=>exportPayrollCsv(payrollRecords,names));
    view.querySelector('#sbPayrollPrint')?.addEventListener('click',()=>window.print());
    if(hr){
      const form=view.querySelector('#sbPayrollForm'),refresh=()=>renderPayrollPreview(view);
      form.querySelector('#sbPayrollEmployee').addEventListener('change',refresh);
      form.querySelector('#sbPayrollPeriod').addEventListener('change',refresh);
      form.addEventListener('submit',issuePayrollRecord);
      WorkTimePayroll.mountPanel(view.querySelector('#sbPayrollAdjustments'),{
        people:employees.filter(p=>p.status==='active').map(p=>({id:p.id,code:p.employee_code,name:p.full_name,department:p.department_name})),
        items:connectedPayrollItems(),month:bangkokDate().slice(0,7),
        persist:(next,ids)=>saveConnectedPayrollItems(next,ids,view),onChange:refresh
      });
      refresh();
    }
  }

  function mountConnectedPayrollImport(panel,view){
    const imp=WorkTimePayrollImport,current=bangkokDate().slice(0,7);
    const unwrap=async promise=>{const {data,error}=await promise;if(error)throw Error(errorText(error));return data;};
    imp.mount(panel,{
      catalog:async()=>{const data=await unwrap(client.from('payroll_import_sources').select('code,name,type,enabled').eq('enabled',true).order('name'));return data;},
      periods:async()=>{const rows=await unwrap(client.rpc('payroll_import_periods'));return [current,...[...new Set(rows.map(r=>String(r.pay_period).slice(0,7)).filter(p=>imp.monthOK(p)&&p!==current))].sort().reverse()];},
      history:async()=>{
        const data=await unwrap(loadAllRows(()=>client.from('payroll_import_batches').select('*').order('created_at',{ascending:false}).order('id')));
        return data.map(r=>({createdAt:r.created_at,type:r.source_type,programName:r.program_name,period:String(r.pay_period).slice(0,7),fileName:r.file_name,total:r.total_count,success:r.success_count,failed:r.failed_count,actor:r.actor_name,status:r.status,rows:r.results}));
      },
      prepare:async(period,internal)=>{
        const records=await unwrap(loadAllRows(()=>client.from('payroll_records').select('*').eq('pay_period',period+'-01').order('version',{ascending:false}).order('id')));
        const list=employees.filter(p=>p.status==='active').map(p=>({id:p.id,code:p.employee_code,name:p.full_name,department:p.department_name}));
        const latest=new Map();for(const row of records)if(!latest.has(row.employee_id))latest.set(row.employee_id,row);
        const internalRows=internal?list.filter(p=>period===current||latest.has(p.id)).map((p,i)=>{
          const saved=latest.get(p.id),s=saved?{base:Number(saved.base_salary),special:saved.special_earnings||[],adjustments:saved.adjustments||[]}:payrollBreakdown(p.id,period);
          return imp.internalRow(p,s.base,s.special,s.adjustments,i+2,!!saved);
        }):[];
        return {people:list,existing:[...latest.keys()],internalRows};
      },
      commit:async(input,policy)=>{
        if(!roleIsHr(profile))throw Error('ไม่มีสิทธิ์นำเข้าเงินเดือน');
        const rows=input.rows.map(r=>({line:r.line,code:r.code,invalid:!!r.error,values:r.error||input.type==='internal'?null:r.values}));
        const result=await unwrap(client.rpc('import_payroll_batch',{p_source_type:input.type,p_program_code:input.programCode||null,p_period:input.period+'-01',p_file_name:input.fileName||null,p_policy:policy,p_rows:rows}));
        try{await reloadData();renderPayrollView(view);}
        catch{showMessage('#sbGlobalMessage','บันทึกการนำเข้าแล้ว กรุณารีเฟรชหน้าเพื่อดูข้อมูลล่าสุด','success');}
        return {success:result.success,failed:result.failed};
      }
    });
  }

  function exportPayrollCsv(rows,names) {
    const csv=[['รอบเดือน','ฉบับ','รหัสพนักงาน','ชื่อพนักงาน','เงินเดือนพื้นฐาน','รายได้พิเศษ','รายได้ก่อนหัก','รวมเงินหัก','ยอดสุทธิ','วันที่ออก'],...rows.map(row=>{
      const deductions=WorkTimePayroll.totals(0,[],row.adjustments||[]).deductions;
      return [String(row.pay_period).slice(0,7),row.version,employees.find(person=>person.id===row.employee_id)?.employee_code||'',names.get(row.employee_id)?.full_name||'ฉัน',row.base_salary,(row.special_earnings||[]).reduce((sum,item)=>sum+Number(item.amount||0),0),row.gross_income,deductions,Number(row.gross_income)-deductions,String(row.created_at).slice(0,10)];
    })].map(line=>line.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='worktime-payroll-'+bangkokDate()+'.csv';link.click();URL.revokeObjectURL(url);
  }

  function payrollBreakdown(employeeId,period) {
    const salary=compensation.find(row=>row.employee_id===employeeId)?.monthly_salary;
    const base=salary==null?null:Number(salary);
    const special=approvalRequests.filter(row=>row.employee_id===employeeId&&row.request_type==='special_earning'&&row.status==='approved'&&String(row.fields?.date||'').slice(0,7)===period).map(row=>({request_id:row.id,type:row.fields?.earningType||'เงินได้พิเศษ',date:row.fields?.date||'',amount:Number(row.fields?.calculatedAmount)||Number(row.fields?.earningBase)*Number(row.fields?.earningRate)/100}));
    const adjustments=connectedPayrollItems().filter(item=>item.employeeId===employeeId&&WorkTimePayroll.applies(item,period));
    return {base,special,adjustments,...WorkTimePayroll.totals(base,special,adjustments)};
  }

  function renderPayrollPreview(view) {
    const employeeId=view.querySelector('#sbPayrollEmployee')?.value,period=view.querySelector('#sbPayrollPeriod')?.value,preview=view.querySelector('#sbPayrollPreview');
    if(!preview)return;
    if(!employeeId||!period){preview.textContent='เลือกพนักงานและรอบเดือน';return;}
    const sums=payrollBreakdown(employeeId,period);
    preview.textContent=sums.base===null?'ยังไม่มีเงินเดือนพื้นฐานในข้อมูล HR':'เงินเดือนพื้นฐาน '+currency(sums.base)+' · รายได้ก่อนหัก '+currency(sums.gross)+' · เงินหัก '+currency(sums.deductions)+' · ยอดสุทธิ '+currency(sums.net);
  }

  async function issuePayrollRecord(event) {
    event.preventDefault();if(!roleIsHr(profile)||loading)return;
    const form=event.currentTarget,employeeId=form.querySelector('#sbPayrollEmployee').value,period=form.querySelector('#sbPayrollPeriod').value,sums=payrollBreakdown(employeeId,period);
    if(sums.base===null){showMessage('#sbGlobalMessage','กรุณาบันทึกเงินเดือนพื้นฐานของพนักงานก่อนออกสลิป','error');return;}
    setLoading(true);
    try{
      const {data:latest,error:lookupError}=await client.from('payroll_records').select('version').eq('employee_id',employeeId).eq('pay_period',period+'-01').order('version',{ascending:false}).limit(1).maybeSingle();
      if(lookupError)throw lookupError;
      const record={company_id:profile.company_id,employee_id:employeeId,pay_period:period+'-01',version:(latest?.version||0)+1,base_salary:sums.base,special_earnings:sums.special,gross_income:sums.gross,prepared_by:session.id};
      if(compensation.some(row=>Object.hasOwn(row,'payroll_adjustments')))record.adjustments=sums.adjustments;
      const {error}=await client.from('payroll_records').insert(record);if(error)throw error;
      await reloadData();renderPayrollView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ออกสลิปและบันทึกแล้ว','success');
    }
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}
    finally{setLoading(false);}
  }

  function renderShiftsView(view) {
    const names=new Map(employees.map(person=>[person.id,person])),shiftNames=new Map(shifts.map(shift=>[shift.id,shift.name])),activeEmployees=employees.filter(person=>person.status==='active'),today=bangkokDate();
    if(activeShiftDepartmentId&&!departments.some(department=>department.id===activeShiftDepartmentId))activeShiftDepartmentId='';
    const visibleEmployees=activeEmployees.filter(person=>!activeShiftDepartmentId||person.department_id===activeShiftDepartmentId),departmentCards=departments.map(department=>`<button type="button" class="sb-department-card ${activeShiftDepartmentId===department.id?'active':''}" data-shift-department="${esc(department.id)}"><b>${esc(department.name)}</b><span>${activeEmployees.filter(person=>person.department_id===department.id).length} คน</span><small>ดูรายชื่อและกะ →</small></button>`).join('');
    const latestByEmployee=new Map();shiftAssignments.slice().sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from))).forEach(row=>{if(!latestByEmployee.has(row.employee_id))latestByEmployee.set(row.employee_id,row);});
    const assignedCount=activeEmployees.filter(person=>{const assignment=latestByEmployee.get(person.id);return assignment&&assignment.effective_from<=today&&(!assignment.effective_to||assignment.effective_to>=today);}).length;
    const shiftApprovals=companySettings?.settings?.shiftApprovals||{};
    const roster=visibleEmployees.map(person=>{const assignment=latestByEmployee.get(person.id),shift=assignment&&shifts.find(item=>item.id===assignment.shift_id),active=assignment&&assignment.effective_from<=today&&(!assignment.effective_to||assignment.effective_to>=today),approval=assignment&&shiftApprovals[assignment.id];return `<tr><td>${esc(person.employee_code)} · ${esc(person.full_name)}</td><td>${esc(person.position||'—')}</td><td>${shift?`${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))} · ${active?'มีผลอยู่':`${dateText(assignment.effective_from)} – ${dateText(assignment.effective_to)}`}`:'ยังไม่กำหนดกะ'}</td><td>${approval?`อนุมัติโดย ${esc(approval.supervisorName)} · HR ${esc(approval.hrName)}`:'รอลงชื่ออนุมัติ'}</td><td>${assignment?`<button type="button" class="sb-button secondary" data-shift-edit="${esc(person.id)}">แก้ไขกะ</button>`:'—'}</td></tr>`;}).join('');
    view.innerHTML=`<section class="sb-card sb-shift-departments"><div class="sb-card-heading"><div><h2>เลือกแผนก</h2><p>เลือกแผนกเพื่อดูรายชื่อพนักงานและกะทำงาน</p></div><button type="button" class="sb-button secondary" data-shift-department="">ทุกแผนก</button></div><div class="sb-department-grid">${departmentCards||'<p class="sb-empty">ยังไม่มีแผนกในระบบ</p>'}</div></section><section class="sb-card sb-wide"><div class="sb-card-heading"><div><h2>${esc(departments.find(item=>item.id===activeShiftDepartmentId)?.name||'พนักงานทุกแผนก')}</h2><p>รายชื่อพนักงานและกะที่มีผล</p></div></div><div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ตำแหน่ง</th><th>กะทำงาน</th><th>การอนุมัติ</th><th></th></tr></thead><tbody>${roster||`<tr><td colspan="5" class="sb-empty">${activeEmployees.length?'ไม่พบพนักงานในแผนกนี้':'ยังไม่มีพนักงานที่ปฏิบัติงาน'}</td></tr>`}</tbody></table></div></section><div class="sb-grid"><section class="sb-card"><h2>เพิ่มกะทำงาน</h2><p>สร้างกะสำเร็จรูปที่เลือกใช้กับพนักงานได้</p><form id="sbShiftForm"><label for="sbShiftName">ชื่อกะ</label><input class="sb-input" id="sbShiftName" maxlength="80" required placeholder="เช่น กะเช้า / กะพิเศษ"><div class="sb-form-grid"><div><label for="sbShiftStart">เริ่มงาน</label><input class="sb-input" id="sbShiftStart" type="time" required value="09:00"></div><div><label for="sbShiftEnd">เลิกงาน</label><input class="sb-input" id="sbShiftEnd" type="time" required value="18:00"></div><div><label for="sbShiftGrace">ผ่อนผัน (นาที)</label><input class="sb-input" id="sbShiftGrace" type="number" min="0" max="240" value="0"></div></div><button class="sb-button" type="submit">บันทึกกะ</button></form></section><section class="sb-card"><h2>กำหนดกะให้พนักงาน</h2><form id="sbAssignmentForm"><input type="hidden" id="sbAssignmentId"><label for="sbAssignmentDepartment">แผนก</label><select class="sb-input" id="sbAssignmentDepartment"><option value="">ทุกแผนก</option>${departments.map(item=>`<option value="${esc(item.id)}" ${item.id===activeShiftDepartmentId?'selected':''}>${esc(item.name)}</option>`).join('')}</select><label for="sbAssignmentEmployee">พนักงาน</label><select class="sb-input" id="sbAssignmentEmployee" required>${visibleEmployees.map(person=>`<option value="${esc(person.id)}">${esc(person.employee_code)} · ${esc(person.full_name)}</option>`).join('')}</select><label for="sbAssignmentShift">กะ</label><select class="sb-input" id="sbAssignmentShift" required>${shifts.filter(shift=>shift.active).map(shift=>`<option value="${esc(shift.id)}">${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))}</option>`).join('')}</select><div class="sb-form-grid"><div><label for="sbAssignmentFrom">เริ่มมีผล</label><input class="sb-input" id="sbAssignmentFrom" type="date" required value="${today}"></div><div><label for="sbAssignmentTo">สิ้นสุด (ถ้ามี)</label><input class="sb-input" id="sbAssignmentTo" type="date"></div></div><label for="sbShiftSupervisorApproval">ลงชื่อผู้บังคับบัญชา</label><input class="sb-input" id="sbShiftSupervisorApproval" maxlength="120" required placeholder="พิมพ์ชื่อ-นามสกุลเพื่อยืนยัน"><label for="sbShiftHRApproval">ลงชื่อ HR</label><input class="sb-input" id="sbShiftHRApproval" maxlength="120" required placeholder="พิมพ์ชื่อ-นามสกุลเพื่อยืนยัน">${WorkTimeHR.daysOffMarkup('weeklyDaysOff')}<button class="sb-button" type="submit">กำหนดกะและบันทึกอนุมัติ</button></form></section></div><section class="sb-card sb-wide"><h2>รายการกะ</h2>${shifts.map(shift=>`<p>${esc(shift.name)} · ${esc(String(shift.work_start).slice(0,5))}–${esc(String(shift.work_end).slice(0,5))} · ${shift.active?'ใช้งาน':'ปิดใช้งาน'} ${shift.active?`<button class="sb-button danger" data-shift-disable="${esc(shift.id)}">ปิดกะ</button>`:''}</p>`).join('')||'<p class="sb-empty">ยังไม่มีกะ · เพิ่มกะใหม่ได้จากแบบฟอร์มด้านบน</p>'}</section>`;
    view.insertAdjacentHTML('afterbegin',`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">ตารางงานของบริษัท</div><h1>จัดการกะ</h1><p>กำหนดกะ วันหยุด และผู้อนุมัติให้พนักงานแต่ละแผนก</p></div><div class="sb-leave-heading-mark" aria-hidden="true">◷</div></section><div class="sb-shift-summary"><article><span>พนักงานปฏิบัติงาน</span><b>${activeEmployees.length}</b></article><article><span>มีกะมีผลวันนี้</span><b>${assignedCount}</b></article><article><span>ยังไม่มีกะวันนี้</span><b>${Math.max(0,activeEmployees.length-assignedCount)}</b></article><article><span>กะที่เปิดใช้งาน</span><b>${shifts.filter(item=>item.active).length}</b></article></div>`);
    view.querySelectorAll('[data-shift-department]').forEach(button=>button.addEventListener('click',()=>{activeShiftDepartmentId=button.dataset.shiftDepartment||'';renderShiftsView(view);}));
    view.querySelector('#sbAssignmentDepartment').addEventListener('change',event=>{activeShiftDepartmentId=event.currentTarget.value;renderShiftsView(view);});
    view.querySelector('#sbShiftForm').addEventListener('submit',createShift);view.querySelector('#sbAssignmentForm').addEventListener('submit',assignShift);
    view.querySelectorAll('[data-shift-edit]').forEach(button=>button.addEventListener('click',()=>{const personId=button.dataset.shiftEdit,assignment=latestByEmployee.get(personId),form=view.querySelector('#sbAssignmentForm');if(!assignment)return;const approval=companySettings?.settings?.shiftApprovals?.[assignment.id]||{};form.querySelector('#sbAssignmentId').value=assignment.id;form.querySelector('#sbAssignmentEmployee').value=personId;form.querySelector('#sbAssignmentShift').value=assignment.shift_id;form.querySelector('#sbAssignmentFrom').value=assignment.effective_from;form.querySelector('#sbAssignmentTo').value=assignment.effective_to||'';form.querySelector('#sbShiftSupervisorApproval').value=approval.supervisorName||'';form.querySelector('#sbShiftHRApproval').value=approval.hrName||'';form.querySelectorAll('[name="weeklyDaysOff"]').forEach(input=>{input.checked=connectedWeeklyOff(personId,assignment.effective_from).map(String).includes(input.value);});form.querySelector('button[type="submit"]').textContent='บันทึกการแก้ไข';form.scrollIntoView({behavior:'smooth',block:'center'});}));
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
    setLoading(true);try{const values={company_id:profile.company_id,employee_id:employeeId,shift_id:shiftId,effective_from:start,effective_to:end};let savedId=assignmentId;if(assignmentId){const result=await client.from('employee_shifts').update(values).eq('id',assignmentId);if(result.error)throw result.error;}else{const result=await client.from('employee_shifts').insert(values).select('id').single();if(result.error)throw result.error;savedId=result.data.id;}const settings={...(companySettings?.settings||{}),shiftApprovals:{...(companySettings?.settings?.shiftApprovals||{}),[savedId]:{supervisorName,hrName,approvedAt:new Date().toISOString()}},weeklyDaysOff:{...(companySettings?.settings?.weeklyDaysOff||{}),[savedId]:[...form.querySelectorAll('[name="weeklyDaysOff"]:checked')].map(input=>Number(input.value))}};const settingsResult=await client.from('company_settings').upsert({company_id:profile.company_id,settings,annual_leave_quota:companySettings?.annual_leave_quota??6},{onConflict:'company_id'});if(settingsResult.error)throw settingsResult.error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage',assignmentId?'แก้ไขกะและบันทึกการอนุมัติแล้ว':'กำหนดกะและบันทึกการอนุมัติแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  async function disableShift(id) {
    if(!window.confirm('ปิดกะนี้หรือไม่?'))return;setLoading(true);try{const {error}=await client.from('shifts').update({active:false}).eq('id',id);if(error)throw error;await reloadData();renderShiftsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','ปิดกะแล้ว','success');}catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderSettingsView(view) {
    if(!settingsAvailable){view.innerHTML='<section class="sb-card"><h2>ตั้งค่าระบบ</h2><div class="sb-status error">ตารางตั้งค่าบริษัทไม่พร้อม กรุณา apply migration 202611140002_worktime_modules.sql</div></section>';return;}
    const settings=companySettings?.settings||{};
    view.innerHTML=`<section class="sb-card"><h2>ตั้งค่าการทำงาน</h2><form id="sbSettingsForm"><div class="sb-form-grid"><div><label for="sbWorkStart">เวลาเริ่มมาตรฐาน</label><input class="sb-input" id="sbWorkStart" type="time" value="${esc(settings.workStart||'09:00')}" required></div><div><label for="sbWorkEnd">เวลาเลิกมาตรฐาน</label><input class="sb-input" id="sbWorkEnd" type="time" value="${esc(settings.workEnd||'18:00')}" required></div><div><label for="sbLateGrace">ผ่อนผัน (นาที)</label><input class="sb-input" id="sbLateGrace" type="number" min="0" max="240" value="${Number(settings.lateGrace)||0}"></div><div><label for="sbLeaveQuota">โควตาพักร้อน (วัน)</label><input class="sb-input" id="sbLeaveQuota" type="number" min="0" max="365" step="0.5" value="${companySettings?.annual_leave_quota??6}"></div></div><div id="sbSettingsMessage" class="sb-status" hidden></div><button class="sb-button" type="submit">บันทึกการตั้งค่า</button></form></section>`;
    view.insertAdjacentHTML('afterbegin','<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">การตั้งค่าของบริษัท</div><h1>ตั้งค่าระบบ</h1><p>กำหนดเวลาและโควตาพักร้อนที่ใช้กับข้อมูลของบริษัท</p></div><div class="sb-leave-heading-mark" aria-hidden="true">⚙</div></section>');
    view.querySelector('#sbSettingsForm').addEventListener('submit',saveSettings);
  }

  async function saveSettings(event) {
    event.preventDefault();const form=event.currentTarget,start=form.querySelector('#sbWorkStart').value,end=form.querySelector('#sbWorkEnd').value,quota=Number(form.querySelector('#sbLeaveQuota').value),grace=Number(form.querySelector('#sbLateGrace').value);
    if(end<=start||quota<0||quota>365||grace<0||grace>240){showMessage('#sbSettingsMessage','กรุณาตรวจสอบช่วงเวลาและค่าที่ตั้ง','error');return;}
    setLoading(true);try{const {error}=await client.from('company_settings').upsert({company_id:profile.company_id,settings:{...(companySettings?.settings||{}),workStart:start,workEnd:end,lateGrace:grace},annual_leave_quota:quota},{onConflict:'company_id'});if(error)throw error;await reloadData();renderSettingsView(root.querySelector('#sbView'));showMessage('#sbGlobalMessage','บันทึกการตั้งค่าแล้ว','success');}catch(error){showMessage('#sbSettingsMessage',errorText(error),'error');}finally{setLoading(false);}
  }

  function renderReportsView(view) {
    const today=bangkokDate(),start=view.querySelector('#sbReportStart')?.value||today,end=view.querySelector('#sbReportEnd')?.value||today,previousDepartment=view.querySelector('#sbReportDepartment')?.value||'';
    view.innerHTML=`<section class="sb-leave-heading"><div><div class="sb-dashboard-eyebrow">ภาพรวมเพื่อการตัดสินใจ</div><h1>รายงานลงเวลา</h1><p>ดูรายการลงเวลาตามช่วงวันที่และแผนก พร้อมส่งออกข้อมูล</p></div><div class="sb-leave-heading-mark" aria-hidden="true">▧</div></section><div class="sb-report-stat-grid" id="sbReportStats"></div><section class="sb-card"><div class="sb-history-controls"><label>ตั้งแต่วันที่<input class="sb-input" id="sbReportStart" type="date" value="${esc(start)}"></label><label>ถึงวันที่<input class="sb-input" id="sbReportEnd" type="date" value="${esc(end)}"></label><label>แผนก<select class="sb-input" id="sbReportDepartment"><option value="">ทุกแผนก</option>${departments.map(item=>`<option value="${esc(item.id)}" ${item.id===previousDepartment?'selected':''}>${esc(item.name)}</option>`).join('')}</select></label><button class="sb-button secondary" id="sbExportAttendance" type="button">ส่งออก CSV</button></div><div id="sbReportTable"></div></section><section class="sb-leave-summary"><article><span>คำขอลารอพิจารณา</span><b>${leaves.filter(row=>row.status==='pending').length}</b></article><article><span>คำขออื่นรอพิจารณา</span><b>${approvalRequests.filter(row=>row.status==='pending').length}</b></article></section>`;
    const draw=()=>{
      const from=view.querySelector('#sbReportStart').value,to=view.querySelector('#sbReportEnd').value,department=view.querySelector('#sbReportDepartment').value;
      const rows=attendance.filter(row=>row.work_date>=from&&row.work_date<=to&&(!department||employees.find(person=>person.id===row.employee_id)?.department_id===department)).sort((a,b)=>b.work_date.localeCompare(a.work_date)||b.clock_in_at.localeCompare(a.clock_in_at));
      const present=new Set(rows.map(row=>row.employee_id)).size,open=rows.filter(row=>!row.clock_out_at).length,done=rows.filter(row=>row.clock_out_at).length,activeCount=employees.filter(person=>person.status==='active'&&(!department||person.department_id===department)).length;
      view.querySelector('#sbReportStats').innerHTML=`<article class="sb-dashboard-stat"><div class="sb-dashboard-stat-top"><span>พนักงานที่ปฏิบัติงาน</span><span class="sb-dashboard-stat-icon navy">♙</span></div><b class="sb-dashboard-stat-value">${activeCount}</b><small>${department?esc(departments.find(item=>item.id===department)?.name||'แผนกที่เลือก'):'ทุกแผนก'}</small></article><article class="sb-dashboard-stat"><div class="sb-dashboard-stat-top"><span>มีรายการลงเวลา</span><span class="sb-dashboard-stat-icon blue">✓</span></div><b class="sb-dashboard-stat-value">${present}</b><small>พนักงานไม่ซ้ำในช่วงวันที่เลือก</small></article><article class="sb-dashboard-stat"><div class="sb-dashboard-stat-top"><span>ยังไม่ลงเวลาออก</span><span class="sb-dashboard-stat-icon amber">◷</span></div><b class="sb-dashboard-stat-value">${open}</b><small>รายการที่ยังเปิดอยู่</small></article><article class="sb-dashboard-stat"><div class="sb-dashboard-stat-top"><span>ลงเวลาออกแล้ว</span><span class="sb-dashboard-stat-icon green">✓</span></div><b class="sb-dashboard-stat-value">${done}</b><small>รายการที่ปิดรอบแล้ว</small></article>`;
      const names=new Map(employees.map(person=>[person.id,person]));
      view.querySelector('#sbReportTable').innerHTML=`<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>วันที่</th><th>รหัสพนักงาน</th><th>พนักงาน</th><th>แผนก</th><th>เวลาเข้า</th><th>เวลาออก</th><th>สถานะ</th></tr></thead><tbody>${rows.map(row=>{const person=names.get(row.employee_id);return `<tr><td>${dateText(row.work_date)}</td><td>${esc(person?.employee_code||'—')}</td><td>${esc(person?.full_name||'พนักงาน')}</td><td>${esc(person?.department_name||'—')}</td><td>${timeText(row.clock_in_at)}</td><td>${timeText(row.clock_out_at)}</td><td><span class="sb-pill ${row.clock_out_at?'approved':'pending'}">${row.clock_out_at?'ออกงานแล้ว':'ยังไม่ออกงาน'}</span></td></tr>`;}).join('')||'<tr><td colspan="7" class="sb-empty">ไม่พบรายการลงเวลาตามเงื่อนไข</td></tr>'}</tbody></table></div>`;
      view.querySelector('#sbExportAttendance').onclick=()=>exportAttendanceCsv(rows);
    };
    view.querySelectorAll('#sbReportStart,#sbReportEnd,#sbReportDepartment').forEach(input=>input.addEventListener('change',draw));draw();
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
    return `<div class="sb-table-wrap"><table class="sb-table"><thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ช่วงวัน / เหตุผล</th><th>สถานะ</th><th>เอกสาร</th>${showActions?'<th>ดำเนินการ</th>':''}</tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(names.get(row.employee_id)?.full_name||'ฉัน')}</td><td>${esc(row.leave_type)}</td><td>${dateText(row.start_date)} – ${dateText(row.end_date)}${row.duration_part==='morning'?'<small class="sb-subtle"><br>ครึ่งวันช่วงเช้า</small>':row.duration_part==='afternoon'?'<small class="sb-subtle"><br>ครึ่งวันช่วงบ่าย</small>':''}${row.reason?`<details class="sb-request-details"><summary>ดูเหตุผลก่อนพิจารณา</summary><p>${esc(row.reason)}</p></details>`:`<small class="sb-subtle"><br>ไม่ได้ระบุเหตุผล</small>`}</td><td><span class="sb-pill ${esc(row.status)}">${esc(statusTh(row.status))}</span>${row.decision_note?`<div class="sb-rejection-reason"><b>เหตุผลที่ไม่อนุมัติ</b><p>${esc(row.decision_note)}</p></div>`:''}</td><td><button class="sb-button secondary" data-leave-print="${esc(row.id)}">พิมพ์</button> <button class="sb-button secondary" data-leave-pdf="${esc(row.id)}">ดาวน์โหลด PDF</button></td>${showActions?`<td>${canReview&&row.status==='pending'?`<button class="sb-button" data-leave-approve="${esc(row.id)}">อนุมัติ</button> <button class="sb-button danger" data-leave-reject="${esc(row.id)}">ไม่อนุมัติ</button>`:canCancel&&row.status==='pending'?`<button class="sb-button danger" data-leave-cancel="${esc(row.id)}">ยกเลิก</button>`:'—'}</td>`:''}</tr>`).join('')||`<tr><td colspan="${showActions?6:5}" class="sb-empty">ยังไม่มีคำขอลา</td></tr>`}</tbody></table></div>`;
  }

  async function punch(action) {
    if(loading)return; setLoading(true);
    try { const {error}=await client.rpc('employee_clock',{action}); if(error)throw error; await reloadData(); shell(); showMessage('#sbGlobalMessage',action==='clock_in'?'ลงเวลาเข้าเรียบร้อย':'ลงเวลาออกเรียบร้อย','success'); }
    catch(error){showMessage('#sbGlobalMessage',errorText(error),'error');} finally{setLoading(false);}
  }

  async function submitLeave(event) {
    event.preventDefault(); const form=event.currentTarget, start=form.querySelector('#sbLeaveStart').value,end=form.querySelector('#sbLeaveEnd').value;
    if(!employee?.id){showMessage('#sbLeaveMessage','ไม่พบข้อมูลพนักงานที่เชื่อมกับบัญชี','error');return;}
    if(form.querySelector('#sbLeaveDuration').value!=='full'&&start!==end){showMessage('#sbLeaveMessage','การลาครึ่งวันต้องเลือกวันเดียวกัน','error');return;}
    if(end<start){showMessage('#sbLeaveMessage','วันสิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม','error');return;}
    setLoading(true);
    try {
      const {data,error}=await client.rpc('employee_submit_leave',{p_leave_type:form.querySelector('#sbLeaveType').value,p_start_date:start,p_end_date:end,p_duration_part:form.querySelector('#sbLeaveDuration').value,p_reason:form.querySelector('#sbLeaveReason').value.trim()||null,p_attachments:[]});
      if(error)throw error;
      void sendRequestPush('leave_requests','created',data?.id||data?.[0]?.id);
      await reloadData(); renderLeaveView(root.querySelector('#sbView')); showMessage('#sbGlobalMessage','ส่งคำขอลาแล้ว','success');
    } catch(error) { showMessage('#sbLeaveMessage',errorText(error),'error'); }
    finally { setLoading(false); }
  }

  function bindLeaveDecisions(container) {
    container.querySelectorAll('[data-leave-pdf],[data-leave-print]').forEach(button=>button.addEventListener('click',()=>{const row=leaves.find(r=>r.id===(button.dataset.leavePdf||button.dataset.leavePrint));if(row)printConnectedRequest(row,true,!!button.dataset.leavePdf);}));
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

  async function signOut() { stopLeaveRequestRealtime(); pushSdkPromise=null; await client.auth.signOut(); session=null;profile=null;employee=null;attendance=[];leaves=[];employees=[];activeView='home';renderLogin(); }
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
