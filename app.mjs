import {parseCsv, calculate, toCsv} from './core.mjs';
const $ = selector => document.querySelector(selector);
let students = [], faculty = [], volunteers = [], result = null, activeFilter = 'assigned', tieMode = 'include', sortDirection = 'asc';
const inputError = $('#input-error');
const themeButton = $('#theme-toggle');
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme !== 'light';
  themeButton.textContent = dark ? '☀' : '☾';
  themeButton.setAttribute('aria-label', dark ? 'Switch to day mode' : 'Switch to night mode');
  themeButton.title = dark ? 'Switch to day mode' : 'Switch to night mode';
  try { localStorage.setItem('faculty-match-theme', theme); } catch {}
}
let savedTheme = 'light';
try { const stored = localStorage.getItem('faculty-match-theme'); savedTheme = stored && stored !== 'light' ? 'dark' : 'light'; } catch {}
setTheme(savedTheme);
themeButton.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
function showError(message='') { inputError.textContent = message; inputError.hidden = !message; }
async function loadFile(input, kind) {
  showError();
  const file = input.files?.[0]; if (!file) return;
  if (file.size > 5 * 1024 * 1024) { showError('Keep each CSV under 5 MB.'); input.value=''; return; }
  try {
    const records = parseCsv(await file.text());
    const required = kind === 'students' ? ['name','usn','section','email_id','cgpa','mentor_name','placement_mentor_name','phone_number'] : kind === 'faculty' ? ['name','email_id','subject','designation_in_department','capacity'] : ['name','usn','email_id'];
    const missing = required.filter(key => !records.headers.includes(key));
    const label = kind === 'students' ? 'student' : kind === 'faculty' ? 'faculty' : 'volunteer';
    if (missing.length) throw new Error(`Missing ${label} column${missing.length>1?'s':''}: ${missing.join(', ')}.`);
    if (!records.length && kind !== 'volunteers') throw new Error(`The ${kind} file needs at least one data row.`);
    if (kind === 'students') students = records;
    else if (kind === 'faculty') faculty = records;
    else volunteers = records;
    $(`#${kind}-file-name`).textContent = `${file.name} · ${records.length} rows`;
    const allFilesLoaded = ['students','faculty','volunteers'].every(type => $(`#${type}-file-name`).textContent.includes(' · '));
    $('#file-status').textContent = allFilesLoaded ? 'FILES LOADED' : 'FILES NEEDED';
    updatePreview();
  } catch (error) { showError(error.message); input.value=''; }
}
$('#students-file').addEventListener('change', event => loadFile(event.target,'students'));
$('#faculty-file').addEventListener('change', event => loadFile(event.target,'faculty'));
$('#volunteers-file').addEventListener('change', event => loadFile(event.target,'volunteers'));
$('#exclude-count').addEventListener('input', updatePreview);
$('#target-count').addEventListener('input', updatePreview);
function configureUnitInput(inputId, unitId) {
  const input = $(inputId), unit = $(unitId);
  input.step = unit.value === 'percent' ? '0.1' : '1';
  input.max = unit.value === 'percent' ? '100' : '';
  updatePreview();
}
$('#exclude-unit').addEventListener('change', () => configureUnitInput('#exclude-count','#exclude-unit'));
$('#target-unit').addEventListener('change', () => configureUnitInput('#target-count','#target-unit'));
$('#allocation-mode').addEventListener('change', updatePreview);
$('#calculate-button').addEventListener('click', updatePreview);
document.querySelectorAll('[data-tie]').forEach(button => button.addEventListener('click', () => {
  tieMode = button.dataset.tie; document.querySelectorAll('[data-tie]').forEach(el => el.classList.toggle('selected',el===button)); updatePreview();
}));
function updatePreview() {
  showError();
  $('#student-count').textContent = students.length || '—'; $('#faculty-count').textContent = faculty.length ? faculty.reduce((sum, person) => sum + (Number(person.capacity) || 0), 0) : '—';
  if (!students.length || !faculty.length || !document.querySelector('#volunteers-file-name').textContent.includes(' · ')) { result=null; $('#assigned-count').textContent='—'; $('#group-list').innerHTML=emptyState(); $('#preview-state').textContent='Waiting for all three files'; $('#export-button').disabled=true; $('#audit').hidden=true; return; }
  try {
    result = calculate(students.map(s=>({...s})),faculty.map(f=>({...f})),volunteers.map(v=>({...v})),{excludeValue:$('#exclude-count').value||0,excludeUnit:$('#exclude-unit').value,targetValue:$('#target-count').value||0,targetUnit:$('#target-unit').value,tieMode,allocationMode:$('#allocation-mode').value});
    $('#assigned-count').textContent=result.assignments.length; $('#preview-state').textContent=`${result.assignments.length} assigned · ${result.excluded.length} excluded · ${result.volunteerCount} volunteers`;
    $('#group-list').innerHTML=result.groups.map(group=>`<div class="faculty-group"><div class="group-head"><span class="faculty-name">${escapeHtml(group.faculty_name)} <span style="color:#9ba69f;font-weight:400">· ${escapeHtml(group.faculty_designation || '')}</span></span><span class="group-count">${group.count} / ${group.capacity} students</span></div><div class="group-meta">${group.section?`Section ${escapeHtml(group.section)} · `:$('#allocation-mode').value==='section_cgpa'&&group.dominantSection?`Mostly section ${escapeHtml(group.dominantSection)} · `:''}${escapeHtml(group.faculty_subject)} · ${group.averageCgpa===null?'No students assigned':`Average CGPA ${group.averageCgpa.toFixed(2)}`}</div><div class="group-meter"><span style="width:${group.capacity?Math.round(group.count/group.capacity*100):0}%"></span></div></div>`).join('') || emptyState();
    $('#export-button').disabled=false; $('#audit').hidden=false; renderDecisions();
  } catch(error) { result=null; $('#assigned-count').textContent='—'; $('#group-list').innerHTML=emptyState(); $('#preview-state').textContent='Check file data'; $('#export-button').disabled=true; $('#audit').hidden=true; showError(error.message); }
}
function emptyState(){return '<div class="empty-state"><div class="empty-illustration"><span></span><span></span><span></span><i>↗</i></div><b>Your preview will appear here</b><p>Upload all three files and choose your allocation rules.</p></div>';}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function renderDecisions(){
  if(!result)return;
  $('#assigned-total').textContent=result.assignments.length; $('#not-assigned-total').textContent=result.excluded.length+result.notSelected.length;
  const assigned=activeFilter==='assigned';
  if(!assigned && ['faculty','subject'].includes($('#sort-mode').value)) $('#sort-mode').value='section';
  $('#sort-mode').querySelector('[value="faculty"]').disabled=!assigned;
  $('#sort-mode').querySelector('[value="subject"]').disabled=!assigned;
  $('#decision-head').innerHTML=assigned?'<tr><th>STUDENT / USN</th><th>CGPA</th><th>SECTION</th><th>STATUS</th><th>FACULTY</th><th>SUBJECT</th></tr>':'<tr><th>STUDENT / USN</th><th>CGPA</th><th>SECTION</th><th>STATUS</th></tr>';
  const key=$('#sort-mode').value;
  const records=activeFilter==='assigned'?[...result.assignments]:[...result.excluded.map(s=>({...s,decision_status:'Excluded'})),...result.notSelected.map(s=>({...s,decision_status:'Not selected'}))];
  records.sort((a,b)=>{
    const left=key==='cgpa'?Number(a.cgpa):String(key==='faculty'?a.faculty_name||'':key==='subject'?a.faculty_subject||'':a.section||'');
    const right=key==='cgpa'?Number(b.cgpa):String(key==='faculty'?b.faculty_name||'':key==='subject'?b.faculty_subject||'':b.section||'');
    const compare=typeof left==='number'?left-right:left.localeCompare(right,undefined,{numeric:true,sensitivity:'base'});
    return (sortDirection==='asc'?compare:-compare) || a.usn.localeCompare(b.usn,undefined,{numeric:true,sensitivity:'base'});
  });
  $('#sort-direction').textContent=key==='cgpa'?(sortDirection==='asc'?'Low–high ↑':'High–low ↓'):(sortDirection==='asc'?'A–Z ↑':'Z–A ↓');
  $('#decision-rows').innerHTML=records.map(s=>`<tr><td><b>${escapeHtml(s.name)}</b><br><span style="color:#94a099">${escapeHtml(s.usn)}</span></td><td>${Number(s.cgpa).toFixed(2)}</td><td>${escapeHtml(s.section)}</td><td><span class="status-pill ${assigned?'':s.decision_status==='Excluded'?'excluded':'not-selected'}">${assigned?'Assigned':s.decision_status}</span></td>${assigned?`<td>${escapeHtml(s.faculty_name)}</td><td>${escapeHtml(s.faculty_subject)}</td>`:''}</tr>`).join('');
}
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{activeFilter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(el=>el.classList.toggle('active',el===button));renderDecisions();}));
$('#sort-mode').addEventListener('change',()=>renderDecisions());
$('#sort-direction').addEventListener('click',()=>{sortDirection=sortDirection==='asc'?'desc':'asc';renderDecisions();});
$('#export-button').addEventListener('click',()=>{if(!result)return;const blob=new Blob(['\ufeff',toCsv(result)],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='faculty-match-allocation.csv';link.click();URL.revokeObjectURL(url);});
$('#download-template').addEventListener('click',()=>{
 const entries=[['students-template.csv','name,usn,section,email_id,cgpa,mentor_name,placement_mentor_name,phone_number\nAarav Sharma,1FM26IS001,A,student001@example.com,8.40,Dr. Meera Nair,Prof. Kiran Shetty,+91-00000-00001\n'],['faculty-template.csv','name,email_id,subject,designation_in_department,capacity\nDr. Meera Nair,faculty001@example.com,Database Management Systems,Associate Professor,40\n'],['volunteers-template.csv','name,usn,email_id\nAarav Sharma,1FM26IS001,student001@example.com\n']];
 entries.forEach(([name,content])=>{const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([content],{type:'text/csv'}));link.download=name;link.click();URL.revokeObjectURL(link.href);});
});
$('#allocation-mode').addEventListener('change',()=>{
 $('#strategy-hint').textContent={keep_sections:'Keeps each faculty group strictly within one section. It can fail if capacities cannot cover each section.',cgpa:'Greedily assigns to the group with the lowest cumulative CGPA, then the smallest group.',section_cgpa:'Groups students mostly with peers from the same section, then balances CGPA across available faculty capacities.'}[$('#allocation-mode').value];
});
