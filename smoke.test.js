const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(new URL('./script.js', `file://${process.cwd()}/`), 'utf8');
const html = fs.readFileSync(new URL('./index.html', `file://${process.cwd()}/`), 'utf8');

class Element {
  constructor(id='') { this.id=id; this.value=''; this.textContent=''; this.innerHTML=''; this.children=[]; this.childNodes=[]; this.listeners={}; this.disabled=false; this.hidden=false; this.open=false; this.dataset={}; this.classList={add(){},remove(){},toggle(){},contains(){return false;}}; this.options=[]; this.nodeType=1; this.tagName=id==='body'?'BODY':'DIV'; }
  addEventListener(type,fn,opts={}) { (this.listeners[type] ||= []).push({fn,once:opts.once}); }
  removeEventListener(type,fn) { this.listeners[type]=(this.listeners[type]||[]).filter(x=>x.fn!==fn); }
  dispatch(type,event={}) { event.preventDefault ||= ()=>{}; event.target ||= this; for(const x of [...(this.listeners[type]||[])]) { x.fn(event); if(x.once)this.removeEventListener(type,x.fn); } }
  replaceChildren(...items) { this.children=[...items]; this.options=[...items]; }
  append(...items) { this.children.push(...items); this.options.push(...items); for(const item of items){item.parent=this;for(const match of (item.innerHTML||'').matchAll(/\bid="([\w-]+)"/g))elements[match[1]] ||= new Element(match[1]);} }
  add(item) { this.append(item); }
  showModal(){this.open=true;}
  close(){this.open=false;this.dispatch('close');}
  remove(){this.removed=true;}
  reset(){for(const e of Object.values(elements))e.value='';}
  closest(selector){return this.matches?.[selector]||(selector==='div'?this:null);}
  querySelector(selector){return resolveElement(selector,this);}
  querySelectorAll(){return [];}
  setAttribute(name,value){this[name]=String(value);}
  hasAttribute(name){return Object.hasOwn(this,name);}
  getAttribute(name){return this[name]??null;}
  insertBefore(item){this.children.unshift(item);}
  before(item){this.parent?.insertBefore(item);}
  prepend(...items){this.children.unshift(...items);}
  insertAdjacentHTML(_position,markup){this.innerHTML+=markup;}
  focus(){}
  click(){this.dispatch('click');}
}
const ids=[...new Set([...`toast clockDate clockTime todayLabel attendanceClock attendanceDate statEmployees statPresent statAbsent statWorking statDone recentBody recentEmpty quickEmployee quickEmployeeInfo quickIn quickOut attendanceEmployee attendancePreview todayIn todayOut todayStatus attendanceIn attendanceOut employeesBody employeesEmpty employeeCount employeeSearch employeeDepartmentFilter employeeStatusFilter historySearch filterDate filterEndDate filterDepartment filterEmployee historyBody historyEmpty reportDate reportDepartment reportDateLabel reportPresent reportAbsent reportHours reportBody reportEmpty employeeDialog employeeForm employeeDialogTitle editEmployeeId empCode empName empDepartment empPosition empWorkStart empWorkEnd empStatus closeEmployeeDialog cancelEmployee confirmDialog confirmTitle confirmMessage confirmOk confirmCancel addEmployeeBtn clearFilters clearEmployeeFilters historyExport reportExport settingsForm workStart workEnd lateGrace dailyWage workdayOtRate holidayRate holidayOtRate resetSettings clearDemoBtn menuToggle pageCrumb topTitle sidebar brand shiftMonth`.split(' '),...[...html.matchAll(/\bid="([\w-]+)"/g)].map(match=>match[1])])];
const elements=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
const resolveElement=(selector,scope)=>{const id=selector.match(/^#([\w-]+)$/)?.[1];if(id&&elements[id])return elements[id];if(id&&scope?.innerHTML?.includes(`id="${id}"`)){scope._children ||= {};return scope._children[selector] ||= new Element(id);}if(scope?.innerHTML?.includes(selector.replace(/[.#\[\]]/g,''))){scope._children ||= {};return scope._children[selector] ||= new Element(selector);}return null;};
const pageNames=['dashboard','attendance','employees','history','reports','settings'];
const pages=pageNames.map(n=>{const e=new Element('page-'+n);e.id='page-'+n;return e;});
const navs=pageNames.map(n=>{const e=new Element('nav-'+n);e.dataset.page=n;return e;});
const mockDoc={addEventListener(){},querySelector(s){return resolveElement(s)||(s.startsWith('.report-')?new Element('report-label'):null);},querySelectorAll(s){return s==='.page'?pages:s==='.nav-link'?navs:s==='[data-go]'?[]:[];},createElement(tag){return new Element(tag);},body:new Element('body'),documentElement:new Element('html')};
class FakeOption {constructor(text,value){this.text=text;this.value=value;}}
const data=new Map();
data.set('worktime_demo_employee_profiles_v2','2');
let exportedBlob;
const ctx={document:mockDoc,Node:{TEXT_NODE:3,ELEMENT_NODE:1},MutationObserver:class{observe(){} disconnect(){}},Option:FakeOption,Intl,Date,Math,JSON,Number,String,Set,Array,Blob,URL:{createObjectURL(blob){exportedBlob=blob;return 'blob:test';},revokeObjectURL(){}},crypto:{randomUUID:()=>`id-${Math.random()}`},setTimeout,clearTimeout,setInterval(){},localStorage:{getItem(k){return data.has(k)?data.get(k):null;},setItem(k,v){data.set(k,v);}},console};
ctx.window=ctx; vm.runInNewContext(fs.readFileSync('worktime-hr.js','utf8'),ctx,{filename:'worktime-hr.js'}); vm.runInNewContext(fs.readFileSync('worktime-flex-demo.js','utf8'),ctx,{filename:'worktime-flex-demo.js'}); vm.runInNewContext(source,ctx,{filename:'script.js'});
const getEmployees=()=>JSON.parse(data.get('worktime_employees_v1'));
const getRecords=()=>JSON.parse(data.get('worktime_attendance_v1'));
assert.ok(elements.demoLoginDepartment.options.some(option=>option.value==='HR'),'demo departments populate on load');
elements.demoLoginDepartment.value='HR';elements.demoLoginDepartment.dispatch('change');
assert.equal(elements.demoLoginEmployee.disabled,false,'choosing HR enables the demo employee selector');
assert.ok(elements.demoLoginEmployee.options.some(option=>option.value==='demo-hr-account'),'HR demo account appears in employee selector');
elements.demoLoginDepartment.value='IT';elements.demoLoginDepartment.dispatch('change');
assert.equal(elements.demoLoginEmployee.disabled,false,'choosing a staff department enables the demo employee selector');
assert.ok(elements.demoLoginEmployee.options.some(option=>option.value.startsWith('demo-')),'staff demo accounts appear in employee selector');
const initialEmployeeCount=getEmployees().length,initialRecordCount=getRecords().length;
assert.ok(initialEmployeeCount>=5,'first run seeds employees');
assert.ok(initialRecordCount>=2,'first run seeds history once');
assert.equal(new Set(getEmployees().map(e=>e.code)).size,initialEmployeeCount,'seeded employee codes are unique');
elements.quickDepartment.value='การตลาด';elements.quickDepartment.dispatch('change');elements.quickEmployee.value='seed-3'; elements.quickEmployee.dispatch('change'); elements.quickOut.click(); assert.equal(getRecords().length,initialRecordCount,'checkout before check-in rejected');
elements.quickDepartment.value='HR';elements.quickDepartment.dispatch('change');elements.quickEmployee.value='seed-1'; elements.quickEmployee.dispatch('change');
elements.quickIn.click(); assert.equal(getRecords().length,initialRecordCount+1,'check-in saved');
elements.quickIn.click(); assert.equal(getRecords().length,initialRecordCount+1,'duplicate check-in blocked');
elements.quickOut.click(); assert.ok(getRecords()[initialRecordCount].checkOut,'check-out saved');
elements.quickOut.click(); assert.equal(getRecords().length,initialRecordCount+1,'duplicate check-out blocked');
elements.quickIn.click(); assert.equal(getRecords().length,initialRecordCount+1,'same-day second shift prevented');
elements.addEmployeeBtn.click();
elements.empCode.value='TEST100'; elements.empFirstName.value='ผู้ทดสอบ'; elements.empLastName.value='ระบบ'; elements.empDepartment.value='ทดสอบ'; elements.empPosition.value='ผู้ทดสอบ'; elements.empWorkEnd.value='15:30'; elements.empStatus.value='active';
elements.employeeForm.dispatch('submit');
assert.equal(getEmployees().length,initialEmployeeCount+1,'employee create persisted');
assert.equal(getEmployees().find(e=>e.code==='TEST100').workEnd,'15:30','per-employee end time saved');
assert.equal(getEmployees().find(e=>e.code==='TEST100').workStart,'','optional unknown start accepted');
assert.ok(elements.employeesBody.children.some(r=>r.innerHTML.includes('ผู้ทดสอบ ระบบ')),'employee appears in table');
elements.quickDepartment.value='ทดสอบ';elements.quickDepartment.dispatch('change');elements.quickEmployee.value=getEmployees().find(e=>e.code==='TEST100').id;elements.quickEmployee.dispatch('change');elements.quickIn.click();
assert.equal(getRecords().at(-1).workStart,'09:00','missing employee start time uses the configured default shift');
assert.ok(elements.recentBody.children.some(r=>r.innerHTML.includes('ผู้ทดสอบ ระบบ')&&(r.innerHTML.includes('เข้างานแล้ว')||r.innerHTML.includes('มาสาย'))),'attendance row shows a valid status');
elements.addEmployeeBtn.click(); elements.empCode.value='TEST100'; elements.empFirstName.value='ซ้ำ'; elements.empLastName.value='ทดสอบ'; elements.empDepartment.value='ทดสอบ'; elements.empPosition.value='ผู้ทดสอบ'; elements.employeeForm.dispatch('submit');
assert.match(elements.toast.textContent,/มีอยู่ในระบบแล้ว/,'duplicate employee code rejected');
let editButton=new Element(); editButton.matches={'[data-edit]':{dataset:{edit:getEmployees().find(e=>e.code==='TEST100').id}}}; elements.employeesBody.dispatch('click',{target:editButton});
elements.empFirstName.value='ผู้ทดสอบ'; elements.empLastName.value='แก้ไข'; elements.employeeForm.dispatch('submit'); assert.equal(getEmployees().find(e=>e.code==='TEST100').name,'ผู้ทดสอบ แก้ไข','employee update persisted');
elements.employeeSearch.value='ไม่มีผลลัพธ์'; elements.employeeSearch.dispatch('input'); assert.equal(elements.employeesBody.children.length,0,'employee search empty state');
elements.employeeSearch.value=''; elements.employeeSearch.dispatch('input');
elements.employeeDepartmentFilter.value='การตลาด'; elements.employeeDepartmentFilter.dispatch('change'); assert.equal(elements.employeesBody.children.length,4,'employee department filter applied');
elements.employeeDepartmentFilter.value=''; elements.employeeStatusFilter.value='inactive'; elements.employeeStatusFilter.dispatch('change'); assert.equal(elements.employeesBody.children.length,0,'employee status filter applied');
elements.employeeStatusFilter.value=''; elements.clearEmployeeFilters.click(); assert.equal(elements.employeesBody.children.length,initialEmployeeCount+1,'employee filters clear');
elements.filterDate.value='2999-01-01'; elements.filterDate.dispatch('change'); assert.equal(elements.historyBody.children.length,0,'history date filter applied');
elements.filterDate.value=''; elements.filterDate.dispatch('change'); assert.ok(elements.historyBody.children.length>0,'clear date restores rows');
const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);const yesterdayIso=`${yesterday.getFullYear()}-${String(yesterday.getMonth()+1).padStart(2,'0')}-${String(yesterday.getDate()).padStart(2,'0')}`;
elements.filterDate.value=yesterdayIso;elements.filterEndDate.value=yesterdayIso;elements.filterDepartment.value='HR';elements.filterDepartment.dispatch('change');assert.equal(elements.historyBody.children.length,1,'combined date range and department filters applied');
elements.clearFilters.click();assert.equal(elements.historyBody.children.length,getRecords().length,'history filters clear');
elements.historyExport.click(); Promise.all([exportedBlob.text(),exportedBlob.arrayBuffer()]).then(([csv,buf])=>{assert.deepEqual([...new Uint8Array(buf).slice(0,3)],[0xef,0xbb,0xbf],'CSV has Excel UTF-8 BOM');assert.ok(csv.includes('"วันที่"'),'CSV header exists');assert.ok(csv.includes('EMP001'),'CSV includes saved attendance data');console.log('PASS: CSV export content and Excel encoding');});
elements.reportDate.value=new Date().toISOString().slice(0,10); elements.reportDate.dispatch('change'); const expectedPresent=new Set(getRecords().filter(r=>r.date===elements.reportDate.value).map(r=>r.employeeId)).size; assert.equal(Number(elements.reportPresent.textContent),expectedPresent,'report counts employees present on selected date');
const testEmp=getEmployees().find(e=>e.code==='EMP001');
const deleteClick=()=>{const btn=new Element();btn.matches={'[data-delete]':{dataset:{delete:testEmp.id}}};elements.employeesBody.dispatch('click',{target:btn});};
deleteClick(); assert.equal(elements.confirmDialog.open,true,'delete requires confirmation'); elements.confirmCancel.click(); assert.ok(getEmployees().some(e=>e.id===testEmp.id),'cancel deletion leaves employee intact');
deleteClick(); elements.confirmOk.click(); assert.ok(!getEmployees().some(e=>e.id===testEmp.id),'confirm deletion removes employee'); assert.ok(getRecords().some(r=>r.id==='sample-att-1'),'employee deletion retains attendance history');
elements.workStart.value='08:30'; elements.workEnd.value='17:30'; elements.lateGrace.value='10'; elements.settingsForm.dispatch('submit');
assert.equal(JSON.parse(data.get('worktime_settings_v1')).workStart,'08:30','settings saved');
for(const el of Object.values(elements))el.listeners={}; vm.runInNewContext(source,ctx,{filename:'script-refresh.js'});
assert.ok(getEmployees().some(e=>e.code==='TEST100'&&e.name==='ผู้ทดสอบ แก้ไข'),'employees persist across reload');
assert.ok(getRecords().some(r=>r.id==='sample-att-1'),'attendance persists across reload');
assert.equal(elements.workStart.value,'08:30','settings persist across reload');
// Some views create their dialogs and form fields dynamically, so checking
// every selector against only the static HTML produces false failures.
const damaged=new Map([['worktime_employees_v1','{bad'],['worktime_attendance_v1','not-json'],['worktime_settings_v1','null']]);
const damagedCtx={...ctx,localStorage:{getItem(k){return damaged.has(k)?damaged.get(k):null;},setItem(k,v){damaged.set(k,v);}}};
for(const el of Object.values(elements))el.listeners={};vm.runInNewContext(source,damagedCtx,{filename:'script-corrupt-storage.js'});
assert.ok(JSON.parse(damaged.get('worktime_employees_v1')).length>=5,'malformed storage recovers without crashing');
console.log('PASS: first-run data, attendance validation, employee create/update/delete-confirm/cancel, duplicate rejection, search, date filters, report, settings and simulated reload persistence');

// Exercise the actual demo approval and roster integration inside the app closure.
const instrumented=source.replace(/\}\)\(\);\s*$/, `
  window.__hrTest={
    setup(id){activeUserId=DEMO_HR_ID;settings.monthlyDaysOff={'2026-12':{[id]:[0,6]}};employees.push({...employee(id),id:'test-coverage-colleague',code:'COVER',name:'พนักงานทดสอบกำลังคน'});saveAll();},
    add(row){approvalRequests.push(row);saveAll();},
    review(id){reviewApprovalRequest(id,true);},
    day(id,date){return demoRosterDay(employee(id),date);},
    shift(id,month){return selectedShiftFor(employee(id),month);},
    documentUser(id){activeUserId=id;},
    submitDocument(){return submitDocumentRequest({preventDefault(){}});},
    renderDocuments(){renderDocumentRequests();},
    minDocumentDate(){return addBusinessDays(todayISO(),3);},
    documents(){return approvalRequests.filter(x=>x.type==='document');},
    approveDocument(id){reviewApprovalRequest(id,true,'','ผู้จัดการ HR');}
  };
})();`);
for(const el of Object.values(elements))el.listeners={};
vm.runInNewContext(instrumented,ctx,{filename:'script-hr-integration.js'});
const hrTest=ctx.__hrTest,personId=getEmployees().find(e=>e.code==='TEST100').id;
hrTest.setup(personId);
hrTest.add({id:'test-swap',employeeId:personId,type:'offday_change',status:'รออนุมัติ',fields:{offDate:'2026-12-20',workDate:'2026-12-21'}});
assert.equal(hrTest.day(personId,'2026-12-20').off,true);
hrTest.review('test-swap');
assert.equal(hrTest.day(personId,'2026-12-20').off,false);
assert.equal(hrTest.day(personId,'2026-12-21').off,true);
// Simulate a request submitted in another tab after the HR screen was opened.
const otherTabRequests=JSON.parse(data.get('worktime_approval_requests_v1'));
otherTabRequests.push({id:'other-tab-swap',employeeId:personId,type:'offday_change',status:'รออนุมัติ',
  fields:{offDate:'2569-12-26',workDate:'2569-12-23'}});
data.set('worktime_approval_requests_v1',JSON.stringify(otherTabRequests));
hrTest.review('other-tab-swap');
const reviewedOtherTab=JSON.parse(data.get('worktime_approval_requests_v1')).find(x=>x.id==='other-tab-swap');
assert.equal(reviewedOtherTab.status,'อนุมัติ');
assert.equal(reviewedOtherTab.fields.offDate,'2026-12-26');
assert.equal(hrTest.day(personId,'2026-12-26').off,false);
assert.equal(hrTest.day(personId,'2026-12-23').off,true);
hrTest.add({id:'invalid-source',employeeId:personId,type:'offday_change',status:'รออนุมัติ',
  fields:{offDate:'2026-12-22',workDate:'2026-12-24'}});
hrTest.review('invalid-source');
assert.equal(JSON.parse(data.get('worktime_approval_requests_v1')).find(x=>x.id==='invalid-source').status,'รออนุมัติ');
assert.match(elements.toast.textContent,/วันที่เลือกยังไม่ใช่วันหยุดที่ได้รับอนุมัติ/);
hrTest.add({id:'test-shift',employeeId:personId,type:'shift_change',status:'รออนุมัติ',fields:{effectiveMonth:'2026-12',requestedShift:'กะบ่าย'}});
hrTest.review('test-shift');
assert.equal(hrTest.shift(personId,'2026-12').workStart,'13:00');
console.log('PASS: approved shift and day-off changes appear in the demo roster');
async function checkDocumentRequests(){
  const fill=()=>{
    elements.documentRequestType.value='หนังสือรับรองการทำงาน';
    elements.documentRequestCopies.value='2';
    elements.documentRequestNeededBy.value=hrTest.minDocumentDate();
    elements.documentRequestDetails.value='ใช้ประกอบการสมัคร';
  };
  hrTest.documentUser('demo-hr-account');
  fill();
  await hrTest.submitDocument();
  const hrRequest=hrTest.documents().find(x=>x.employeeId==='demo-hr-account');
  assert.ok(hrRequest,'HR submits under their own account');
  assert.equal(hrRequest.fields.documentCopies,'2');
  assert.equal(hrRequest.status,'รออนุมัติ');
  assert.equal(elements.documentRequestFormPanel.hidden,false);
  hrTest.documentUser(personId);
  fill();
  await hrTest.submitDocument();
  const staffRequest=hrTest.documents().find(x=>x.employeeId===personId);
  assert.ok(staffRequest,'staff use the same form and storage');
  hrTest.documentUser('demo-hr-account');
  elements.documentRequestScope.value='mine';
  elements.documentRequestTypeFilter.value='all';
  hrTest.renderDocuments();
  assert.equal(elements.documentRequestBody.children.length,1,'HR can filter to own requests');
  hrTest.approveDocument(hrRequest.id);
  assert.equal(hrRequest.status,'อนุมัติ','review updates the requester status');
  assert.ok(elements.documentRequestBody.children[0].innerHTML.includes('อนุมัติ'));
  elements.documentRequestScope.value='all';
  hrTest.renderDocuments();
  assert.equal(elements.documentRequestBody.children.length,hrTest.documents().length,'HR can still review all requests');
  hrTest.documentUser(personId);
  hrTest.renderDocuments();
  assert.equal(elements.documentRequestBody.children.length,hrTest.documents().filter(x=>x.employeeId===personId).length,'staff only see their own requests');
  console.log('PASS: HR and staff document submission, status and request visibility');
}
checkDocumentRequests().catch(error=>{console.error(error);process.exitCode=1;});
