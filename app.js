function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.length === 0) quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(value => value.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  row.push(cell);
  if (row.some(value => value.trim() !== '')) rows.push(row);
  if (!rows.length) throw new Error('The CSV file is empty.');
  const headers = rows.shift().map(value => value.trim().replace(/^\uFEFF/, '').toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error('The CSV has duplicate column names.');
  const records = rows.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`Row ${index + 2} has ${values.length} values; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((header, i) => [header, values[i].trim()]));
  });
  Object.defineProperty(records, 'headers', {value:headers});
  return records;
}

function validateInputs(students, faculty, volunteers) {
  if (!students.length) throw new Error('Add at least one student.');
  if (!faculty.length) throw new Error('Add at least one faculty member.');
  const unique = (records, key, label) => {
    const ids = records.map(record => record[key]);
    if (ids.some(value => !value)) throw new Error(`${label} records need a non-empty ${key.replace('_', ' ')}.`);
    if (new Set(ids).size !== ids.length) throw new Error(`${label} IDs must be unique.`);
  };
  unique(students, 'usn', 'Student');
  unique(faculty, 'email_id', 'Faculty');
  unique(volunteers, 'usn', 'Volunteer');
  const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
  students.forEach((student, i) => {
    const cgpa = Number(student.cgpa);
    if (!student.name) throw new Error(`Student row ${i + 1} needs a name.`);
    if (!student.section) throw new Error(`Student row ${i + 1} needs a section.`);
    if (!validEmail(student.email_id)) throw new Error(`Student ${student.usn} needs a valid email_id.`);
    if (!student.mentor_name) throw new Error(`Student ${student.usn} needs a mentor_name.`);
    if (!student.placement_mentor_name) throw new Error(`Student ${student.usn} needs a placement_mentor_name.`);
    const phoneDigits = String(student.phone_number || '').replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) throw new Error(`Student ${student.usn} needs a phone_number containing 10 to 15 digits.`);
    if (String(student.cgpa).trim() === '' || !Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) throw new Error(`Student ${student.usn} needs a CGPA from 0 to 10.`);
    student.cgpa = cgpa;
  });
  faculty.forEach((person, i) => {
    const capacity = Number(person.capacity);
    if (!person.name) throw new Error(`Faculty row ${i + 1} needs a name.`);
    if (!validEmail(person.email_id)) throw new Error(`Faculty row ${i + 1} needs a valid email_id.`);
    if (!person.subject) throw new Error(`Faculty row ${i + 1} needs a subject.`);
    if (!person.designation_in_department) throw new Error(`Faculty ${person.email_id} needs a designation_in_department.`);
    if (String(person.capacity).trim() === '' || !Number.isInteger(capacity) || capacity < 0) throw new Error(`Faculty ${person.email_id} needs a whole-number capacity of 0 or more.`);
    person.capacity = capacity;
    // The faculty email provides a stable tie-breaker because this file has no separate ID column.
    person.id = person.email_id;
  });
  const studentIds = new Set(students.map(student => student.usn));
  volunteers.forEach((volunteer, i) => {
    if (!volunteer.name) throw new Error(`Volunteer row ${i + 1} needs a name.`);
    if (!validEmail(volunteer.email_id)) throw new Error(`Volunteer row ${i + 1} needs a valid email_id.`);
    if (!studentIds.has(volunteer.usn)) throw new Error(`Volunteer USN ${volunteer.usn} does not appear in the student file.`);
  });
}

const byId = (a, b) => a.usn.localeCompare(b.usn, undefined, {numeric:true, sensitivity:'base'});
function rankByCgpa(a, b) { return b.cgpa - a.cgpa || byId(a, b); }

function calculate(students, faculty, volunteers, settings) {
  validateInputs(students, faculty, volunteers);
  if (!['cgpa','section_cgpa','keep_sections'].includes(settings.allocationMode)) throw new Error('Choose a valid faculty allocation method.');
  const excludeValue = Number(settings.excludeValue);
  const targetValue = Number(settings.targetValue);
  const excludeUnit = settings.excludeUnit || 'students';
  const targetUnit = settings.targetUnit || 'students';
  if (!Number.isFinite(excludeValue) || excludeValue < 0 || !['students','percent'].includes(excludeUnit) || (excludeUnit === 'students' && !Number.isInteger(excludeValue)) || (excludeUnit === 'percent' && excludeValue > 100)) throw new Error('Top N must be a non-negative whole number or a percentage from 0 to 100.');
  if (!Number.isFinite(targetValue) || targetValue < 0 || !['students','percent'].includes(targetUnit) || (targetUnit === 'students' && !Number.isInteger(targetValue)) || (targetUnit === 'percent' && targetValue > 100)) throw new Error('M must be a non-negative whole number or a percentage from 0 to 100.');
  if (!['include', 'exact'].includes(settings.tieMode)) throw new Error('Choose how to handle CGPA ties.');

  const ranked = [...students].sort(rankByCgpa);
  const volunteerIds = new Set(volunteers.map(volunteer => volunteer.usn));
  const excludeCount = excludeUnit === 'percent' ? Math.ceil(students.length * excludeValue / 100) : excludeValue;
  const exclusionLabel = excludeUnit === 'percent' ? `top ${excludeValue}% (${excludeCount} ${excludeCount === 1 ? 'student' : 'students'})` : `top ${excludeCount} students`;
  const cutoff = excludeCount > 0 ? ranked[Math.min(excludeCount, ranked.length) - 1]?.cgpa : undefined;
  const excluded = excludeCount === 0 ? [] : ranked.filter((student, index) =>
    index < excludeCount || (settings.tieMode === 'include' && student.cgpa === cutoff)
  ).map(student => ({...student, volunteer:volunteerIds.has(student.usn), reason:`Excluded from participation: ${exclusionLabel} department-wide by CGPA${settings.tieMode === 'include' && student.cgpa === cutoff && ranked.indexOf(student) >= excludeCount ? ', tied at the cutoff' : ''}.`}));
  const excludedIds = new Set(excluded.map(student => student.usn));
  const eligible = students.filter(student => !excludedIds.has(student.usn));
  const targetCount = targetUnit === 'percent' ? Math.ceil(eligible.length * targetValue / 100) : targetValue;
  const availableVolunteers = eligible.filter(student => volunteerIds.has(student.usn)).sort(rankByCgpa);
  if (availableVolunteers.length > targetCount) throw new Error(`There are ${availableVolunteers.length} eligible volunteers but M is ${targetCount}. Increase M or reduce the volunteer list.`);
  if (eligible.length < targetCount) throw new Error(`M is ${targetCount}, but only ${eligible.length} students remain after excluding the top N.`);
  const capacityTotal = faculty.reduce((total, person) => total + person.capacity, 0);
  if (capacityTotal < targetCount) throw new Error(`Faculty capacity totals ${capacityTotal}, which is less than M (${targetCount}).`);

  const selectedIds = new Set(availableVolunteers.map(student => student.usn));
  const selected = [...availableVolunteers];
  const remainingPlaces = targetCount - selected.length;
  const highestRankedOthers = eligible.filter(student => !selectedIds.has(student.usn)).sort(rankByCgpa).slice(0, remainingPlaces);
  selected.push(...highestRankedOthers);
  const selectedSorted = selected.sort(rankByCgpa).map(student => ({
    ...student,
    volunteer: volunteerIds.has(student.usn),
    selection_reason: volunteerIds.has(student.usn) ? 'Selected first from the volunteer file.' : 'Selected by CGPA after volunteer priority.'
  }));

  const groups = faculty.map(person => ({faculty:person, students:[], sections:{}, cgpaTotal:0}));
  const addStudent = (group, student) => {
    group.students.push(student);
    group.sections[student.section] = (group.sections[student.section] || 0) + 1;
    group.cgpaTotal += student.cgpa;
  };
  const availableGroups = () => groups.filter(group => group.students.length < group.faculty.capacity);

  if (settings.allocationMode === 'keep_sections' && selectedSorted.length) {
    const buckets = [...new Set(selectedSorted.map(student => student.section))].sort().map(section => ({
      section,
      students:selectedSorted.filter(student => student.section === section),
      facultyGroups:[]
    })).sort((a,b) => b.students.length - a.students.length || a.section.localeCompare(b.section));
    if (groups.length < buckets.length) throw new Error(`Keep sections together needs at least one faculty member for each of the ${buckets.length} selected sections.`);
    const unassignedGroups = [...groups].sort((a,b) => b.faculty.capacity - a.faculty.capacity || a.faculty.id.localeCompare(b.faculty.id));
    for (const bucket of buckets) bucket.facultyGroups.push(unassignedGroups.shift());
    const sectionCapacity = bucket => bucket.facultyGroups.reduce((sum, group) => sum + group.faculty.capacity, 0);
    while (buckets.some(bucket => sectionCapacity(bucket) < bucket.students.length)) {
      const needing = buckets.filter(bucket => sectionCapacity(bucket) < bucket.students.length)
        .sort((a,b) => (b.students.length - sectionCapacity(b)) - (a.students.length - sectionCapacity(a)) || b.students.length / Math.max(1, sectionCapacity(b)) - a.students.length / Math.max(1, sectionCapacity(a)) || a.section.localeCompare(b.section));
      const bucket = needing[0];
      const nextGroup = unassignedGroups.shift();
      if (!nextGroup) throw new Error(`Faculty capacity cannot cover the selected students while keeping sections together (section ${bucket.section} needs ${bucket.students.length} places).`);
      bucket.facultyGroups.push(nextGroup);
    }
    while (unassignedGroups.length) {
      const bucket = buckets.filter(item => item.facultyGroups.length < item.students.length)
        .sort((a,b) => b.students.length / a.facultyGroups.length - a.students.length / b.facultyGroups.length || a.section.localeCompare(b.section))[0];
      if (!bucket) break;
      bucket.facultyGroups.push(unassignedGroups.shift());
    }
    for (const bucket of buckets) {
      bucket.facultyGroups.forEach(group => { group.section = bucket.section; });
      for (const student of bucket.students) {
        const target = bucket.facultyGroups.filter(group => group.students.length < group.faculty.capacity)
          .sort((a,b) => a.students.length - b.students.length || a.faculty.id.localeCompare(b.faculty.id))[0];
        if (!target) throw new Error(`Faculty capacity cannot cover the selected students in section ${bucket.section}.`);
        addStudent(target, student);
      }
    }
  } else if (settings.allocationMode === 'section_cgpa' && selectedSorted.length) {
    const buckets = [...new Set(selectedSorted.map(student => student.section))].sort().map(section => ({
      section,
      students:selectedSorted.filter(student => student.section === section).sort(rankByCgpa)
    })).sort((a,b) => b.students.length - a.students.length || a.section.localeCompare(b.section));
    for (const bucket of buckets) {
      const candidates = availableGroups().sort((a,b) => {
        const affinity = group => group.sections[bucket.section] ? 0 : group.students.length === 0 ? 1 : 2;
        return affinity(a) - affinity(b) || (b.faculty.capacity - b.students.length) - (a.faculty.capacity - a.students.length) || a.faculty.id.localeCompare(b.faculty.id);
      });
      const sectionGroups = [];
      let availableCapacity = 0;
      for (const group of candidates) {
        sectionGroups.push(group);
        availableCapacity += group.faculty.capacity - group.students.length;
        if (availableCapacity >= bucket.students.length) break;
      }
      if (availableCapacity < bucket.students.length) throw new Error(`Faculty capacity cannot cover the selected students in section ${bucket.section}.`);

      let unassignedStudents = bucket.students.length;
      const quotas = sectionGroups.map(group => {
        const count = Math.min(unassignedStudents, group.faculty.capacity - group.students.length);
        unassignedStudents -= count;
        return {group, count, assigned:0};
      }).filter(item => item.count > 0);
      // Spread CGPA ranks across the selected groups in proportion to their
      // available places. This keeps section-focused groups from receiving
      // only the highest or lowest CGPAs when a section spans faculty.
      for (let index = 0; index < bucket.students.length; index++) {
        const target = quotas.filter(item => item.assigned < item.count).sort((a,b) => {
          const desiredA = ((index + 1) * a.count / bucket.students.length) - a.assigned;
          const desiredB = ((index + 1) * b.count / bucket.students.length) - b.assigned;
          return desiredB - desiredA || a.group.faculty.id.localeCompare(b.group.faculty.id);
        })[0];
        if (!target) throw new Error(`Faculty capacity cannot cover the selected students in section ${bucket.section}.`);
        addStudent(target.group, bucket.students[index]);
        target.assigned++;
      }
    }
  } else {
    for (const student of selectedSorted) {
      const candidates = availableGroups();
      if (!candidates.length) throw new Error('Faculty capacity was reached before all M students could be assigned.');
      candidates.sort((a,b) => {
        if (settings.allocationMode === 'cgpa') return a.cgpaTotal - b.cgpaTotal || a.students.length - b.students.length || a.faculty.id.localeCompare(b.faculty.id);
        throw new Error('Choose a valid faculty allocation method.');
      });
      addStudent(candidates[0], student);
    }
  }

  const assignments = groups.flatMap(group => group.students.map(student => ({
    ...student,
    faculty_id:group.faculty.id,
    faculty_name:group.faculty.name,
    faculty_email_id:group.faculty.email_id,
    faculty_designation:group.faculty.designation_in_department,
    faculty_subject:group.faculty.subject,
    faculty_capacity:group.faculty.capacity,
    allocation_reason:settings.allocationMode === 'cgpa' ? 'Assigned to the group with the lowest cumulative CGPA.' : settings.allocationMode === 'section_cgpa' ? `Grouped primarily with section ${student.section}; CGPA balanced within capacity.` : `Assigned to a faculty group reserved for section ${student.section}.`,
    reason:`${student.selection_reason} ${settings.allocationMode === 'cgpa' ? 'Assigned to the group with the lowest cumulative CGPA.' : settings.allocationMode === 'section_cgpa' ? `Grouped primarily with section ${student.section}; CGPA balanced within capacity.` : `Assigned to a faculty group reserved for section ${student.section}.`}`
  })));
  const notSelected = eligible.filter(student => !selectedIds.has(student.usn) && !highestRankedOthers.some(chosen => chosen.usn === student.usn)).map(student => ({
    ...student,
    volunteer:volunteerIds.has(student.usn),
    reason:`Not selected: the ${targetCount} available assignment places went to volunteers first, then to students with higher CGPA.`
  }));
  const groupsResult = groups.map(group => ({
    faculty_id:group.faculty.id,
    faculty_name:group.faculty.name,
    faculty_email_id:group.faculty.email_id,
    faculty_designation:group.faculty.designation_in_department,
    faculty_subject:group.faculty.subject,
    capacity:group.faculty.capacity,
    section:group.section || null,
    dominantSection:Object.entries(group.sections).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null,
    count:group.students.length,
    averageCgpa:group.students.length ? group.cgpaTotal / group.students.length : null
  }));
  return {assignments, excluded, notSelected, groups:groupsResult, targetCount, volunteerCount:availableVolunteers.length, capacityTotal};
}

function toCsv(result) {
  const rows = [['name','usn','section','email_id','cgpa','mentor_name','placement_mentor_name','phone_number','volunteer','faculty_name','status','reason']];
  result.assignments.forEach(s => {
    const method = s.allocation_reason.includes('CGPA balanced') ? 'Section + CGPA' : s.allocation_reason.includes('cumulative CGPA') ? 'CGPA balance' : 'Section grouped';
    const reason = `${s.volunteer ? 'Volunteer' : 'High CGPA'} · ${method}`;
    rows.push([s.name,s.usn,s.section,s.email_id,s.cgpa,s.mentor_name,s.placement_mentor_name,s.phone_number,s.volunteer?'yes':'no',s.faculty_name,'assigned',reason]);
  });
  result.excluded.forEach(s => rows.push([s.name,s.usn,s.section,s.email_id,s.cgpa,s.mentor_name,s.placement_mentor_name,s.phone_number,s.volunteer?'yes':'no','','excluded','Top N by CGPA']));
  result.notSelected.forEach(s => rows.push([s.name,s.usn,s.section,s.email_id,s.cgpa,s.mentor_name,s.placement_mentor_name,s.phone_number,s.volunteer?'yes':'no','','not_selected','Outside M selection']));
  return rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"','""')}"`).join(',')).join('\r\n');
}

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
