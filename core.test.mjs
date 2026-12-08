import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv, validateInputs, calculate, toCsv} from './core.mjs';

const makeStudent=(name,usn,cgpa,section)=>({name,usn,cgpa:String(cgpa),section,email_id:`${usn.toLowerCase()}@example.com`,mentor_name:'Faculty One',placement_mentor_name:'Faculty Two',phone_number:'0000000001'});
const students=[
  makeStudent('Student One','S1',9.5,'A'),
  makeStudent('Student Two','S2',9.5,'B'),
  makeStudent('Student Three','S3',8,'A'),
  makeStudent('Student Four','S4',7,'B'),
  makeStudent('Student Five','S5',6,'A')
];
const faculty=[
  {name:'Faculty One',email_id:'faculty1@example.com',subject:'Networks',designation_in_department:'Professor',capacity:'3'},
  {name:'Faculty Two',email_id:'faculty2@example.com',subject:'Databases',designation_in_department:'Associate Professor',capacity:'2'}
];
const volunteers=[{name:'Student Three',usn:'S3',email_id:'s3@example.com'},{name:'Student Four',usn:'S4',email_id:'s4@example.com'}];
const settings={excludeValue:1,excludeUnit:'students',targetValue:3,targetUnit:'students',tieMode:'include',allocationMode:'section_cgpa'};
const clone=value=>structuredClone(value);

test('CSV parser handles quoted commas and escaped quotes',()=>{
  assert.deepEqual(parseCsv('student_id,name\nS1,"Doe, Jane"\nS2,"A ""quoted"" name"'),[{student_id:'S1',name:'Doe, Jane'},{student_id:'S2',name:'A "quoted" name'}]);
});
test('CSV parser rejects malformed row width and unclosed quotes',()=>{
  assert.throws(()=>parseCsv('a,b\n1'),/expected 2/);
  assert.throws(()=>parseCsv('a\n"bad'),/unclosed/);
});
test('excludes top N by CGPA and includes ties when selected',()=>{
  const result=calculate(clone(students),clone(faculty),clone(volunteers),settings);
  assert.deepEqual(result.excluded.map(s=>s.usn),['S1','S2']);
  const exact=calculate(clone(students),clone(faculty),clone(volunteers),{...settings,tieMode:'exact'});
  assert.deepEqual(exact.excluded.map(s=>s.usn),['S1']);
});
test('percentage N uses the full roster and percentage M uses the post-exclusion roster',()=>{
  const result=calculate(clone(students),clone(faculty),clone(volunteers),{...settings,excludeValue:20,excludeUnit:'percent',targetValue:50,targetUnit:'percent'});
  assert.equal(result.excluded.length,2); // 20% of five rounds up to one; tied cutoff includes both.
  assert.equal(result.targetCount,2); // 50% of the three students remaining rounds up to two.
  assert.equal(result.assignments.length,2);
  assert.match(result.excluded[0].reason,/20% \(1 student\)/);
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,excludeUnit:'percent',excludeValue:101}),/0 to 100/);
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetUnit:'percent',targetValue:101}),/0 to 100/);
});
test('volunteers are selected before higher CGPA non-volunteers',()=>{
  const result=calculate(clone(students),clone(faculty),clone(volunteers),{...settings,excludeValue:0,targetValue:3,tieMode:'exact'});
  assert.deepEqual(new Set(result.assignments.map(s=>s.usn)),new Set(['S1','S3','S4']));
  assert.equal(result.assignments.find(s=>s.usn==='S3').volunteer,true);
  assert.equal(result.assignments.find(s=>s.usn==='S1').volunteer,false);
  assert.deepEqual(result.notSelected.map(s=>s.usn),['S2','S5']);
});
test('volunteers who are excluded by top N are not assigned',()=>{
  const volunteerList=[...clone(volunteers),{name:'Student One',usn:'S1',email_id:'s1@example.com'}];
  const result=calculate(clone(students),clone(faculty),volunteerList,{...settings,targetValue:2});
  assert.deepEqual(new Set(result.assignments.map(s=>s.usn)),new Set(['S3','S4']));
  assert.ok(result.excluded.some(s=>s.usn==='S1'));
});
test('rejects too many volunteers, unknown volunteer USNs, and insufficient capacity',()=>{
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetValue:1}),/eligible volunteers/);
  assert.throws(()=>validateInputs(clone(students),clone(faculty),[{name:'Unknown',usn:'NOPE',email_id:'unknown@example.com'}]),/does not appear/);
  const lowCapacity=clone(faculty).map(person=>({...person,capacity:'1'}));
  assert.throws(()=>calculate(clone(students),lowCapacity,clone(volunteers),{...settings,excludeValue:0,targetValue:3}),/capacity totals 2/);
});
test('allocation strategies remain deterministic and never exceed faculty capacity',()=>{
  for(const allocationMode of ['cgpa','section_cgpa','keep_sections']){
    const config={...settings,excludeValue:0,targetValue:3,allocationMode};
    const one=calculate(clone(students),clone(faculty),clone(volunteers),config);
    const two=calculate(clone(students),clone(faculty),clone(volunteers),config);
    assert.deepEqual(one,two);
    assert.ok(one.groups.every(group=>group.count<=group.capacity));
    assert.equal(one.assignments.length,3);
  }
});
test('rejects removed faculty allocation strategies',()=>{
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,allocationMode:'equal'}),/valid faculty allocation/);
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,allocationMode:'section'}),/valid faculty allocation/);
});
test('section plus CGPA mode keeps sections together when possible and balances their CGPA ranks',()=>{
  const oneSection=Array.from({length:10},(_,index)=>makeStudent(`A${index+1}`,`A${index+1}`,10-index,'A'));
  const capacities=[{name:'Faculty 1',email_id:'f1@example.com',subject:'Networks',designation_in_department:'Professor',capacity:'4'},{name:'Faculty 2',email_id:'f2@example.com',subject:'Databases',designation_in_department:'Associate Professor',capacity:'3'},{name:'Faculty 3',email_id:'f3@example.com',subject:'Systems',designation_in_department:'Assistant Professor',capacity:'3'}];
  const result=calculate(oneSection,capacities,[],{...settings,excludeValue:0,targetValue:10,allocationMode:'section_cgpa'});
  assert.equal(result.assignments.length,10);
  assert.ok(result.groups.filter(group=>group.count).every(group=>group.dominantSection==='A'));
  const averages=result.groups.filter(group=>group.averageCgpa!==null).map(group=>group.averageCgpa);
  assert.ok(Math.max(...averages)-Math.min(...averages)<=1);
});
test('keep sections together does not mix sections within faculty groups',()=>{
  const result=calculate(clone(students),clone(faculty),clone(volunteers),{...settings,excludeValue:0,targetValue:3,allocationMode:'keep_sections'});
  for(const group of result.groups.filter(g=>g.count)){
    const rows=result.assignments.filter(s=>s.faculty_id===group.faculty_id);
    assert.equal(new Set(rows.map(s=>s.section)).size,1);
    assert.equal(rows[0].section,group.section);
  }
});
test('validates student IDs, CGPA, faculty capacity, and integer counts',()=>{
  assert.throws(()=>validateInputs([{...students[0]},{...students[1],usn:'S1'}],clone(faculty),clone(volunteers)),/unique/);
  assert.throws(()=>validateInputs([{...students[0],cgpa:11}],clone(faculty),clone(volunteers)),/from 0 to 10/);
  assert.throws(()=>validateInputs(clone(students),[{...faculty[0],capacity:'2.5'},clone(faculty[1])],clone(volunteers)),/whole-number capacity/);
  assert.throws(()=>validateInputs([{...students[0],cgpa:''}],clone(faculty),clone(volunteers)),/from 0 to 10/);
  assert.throws(()=>validateInputs(clone(students),[{...faculty[0],capacity:''},clone(faculty[1])],clone(volunteers)),/whole-number capacity/);
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetValue:3.5}),/whole number/);
});
test('CSV export separates assignments, top-N exclusions, and unselected students',()=>{
  const csv=toCsv(calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetValue:2}));
  const headers=csv.split('\r\n')[0].split(',').map(value=>value.replaceAll('"',''));
  assert.deepEqual(headers,['name','usn','section','email_id','cgpa','mentor_name','placement_mentor_name','phone_number','volunteer','faculty_name','status','reason']);
  assert.equal(headers.at(-2),'status');
  assert.ok(!headers.some(header=>['faculty_email_id','subject','designation_in_department','faculty_capacity'].includes(header)));
  assert.ok(csv.split('\r\n').slice(1).every(row=>row.split(',').at(-1).length < 45));
  assert.match(csv,/"assigned"/);
  assert.match(csv,/"excluded"/);
  assert.match(csv,/"not_selected"/);
});
