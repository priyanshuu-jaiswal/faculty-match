import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv, validateInputs, calculate, toCsv} from './core.mjs';

const students=[
  {name:'Student One',usn:'S1',cgpa:'9.5',section:'A'},
  {name:'Student Two',usn:'S2',cgpa:'9.5',section:'B'},
  {name:'Student Three',usn:'S3',cgpa:'8',section:'A'},
  {name:'Student Four',usn:'S4',cgpa:'7',section:'B'},
  {name:'Student Five',usn:'S5',cgpa:'6',section:'A'}
];
const faculty=[
  {id:'F1',name:'Faculty One',subject:'Networks',capacity:'3'},
  {id:'F2',name:'Faculty Two',subject:'Databases',capacity:'2'}
];
const volunteers=[{name:'Student Three',usn:'S3'},{name:'Student Four',usn:'S4'}];
const settings={excludeCount:1,targetCount:3,tieMode:'include',allocationMode:'equal'};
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
test('volunteers are selected before higher CGPA non-volunteers',()=>{
  const result=calculate(clone(students),clone(faculty),clone(volunteers),{...settings,excludeCount:0,targetCount:3,tieMode:'exact'});
  assert.deepEqual(new Set(result.assignments.map(s=>s.usn)),new Set(['S1','S3','S4']));
  assert.equal(result.assignments.find(s=>s.usn==='S3').volunteer,true);
  assert.equal(result.assignments.find(s=>s.usn==='S1').volunteer,false);
  assert.deepEqual(result.notSelected.map(s=>s.usn),['S2','S5']);
});
test('volunteers who are excluded by top N are not assigned',()=>{
  const volunteerList=[...clone(volunteers),{name:'Student One',usn:'S1'}];
  const result=calculate(clone(students),clone(faculty),volunteerList,{...settings,targetCount:2});
  assert.deepEqual(new Set(result.assignments.map(s=>s.usn)),new Set(['S3','S4']));
  assert.ok(result.excluded.some(s=>s.usn==='S1'));
});
test('rejects too many volunteers, unknown volunteer USNs, and insufficient capacity',()=>{
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetCount:1}),/eligible volunteers/);
  assert.throws(()=>validateInputs(clone(students),clone(faculty),[{name:'Unknown',usn:'NOPE'}]),/does not appear/);
  const lowCapacity=clone(faculty).map(person=>({...person,capacity:'1'}));
  assert.throws(()=>calculate(clone(students),lowCapacity,clone(volunteers),{...settings,excludeCount:0,targetCount:3}),/capacity totals 2/);
});
test('allocation strategies remain deterministic and never exceed faculty capacity',()=>{
  for(const allocationMode of ['equal','section','cgpa','keep_sections']){
    const config={...settings,excludeCount:0,targetCount:3,allocationMode};
    const one=calculate(clone(students),clone(faculty),clone(volunteers),config);
    const two=calculate(clone(students),clone(faculty),clone(volunteers),config);
    assert.deepEqual(one,two);
    assert.ok(one.groups.every(group=>group.count<=group.capacity));
    assert.equal(one.assignments.length,3);
  }
});
test('keep sections together does not mix sections within faculty groups',()=>{
  const result=calculate(clone(students),clone(faculty),clone(volunteers),{...settings,excludeCount:0,targetCount:3,allocationMode:'keep_sections'});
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
  assert.throws(()=>calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetCount:3.5}),/whole number/);
});
test('CSV export separates assignments, top-N exclusions, and unselected students',()=>{
  const csv=toCsv(calculate(clone(students),clone(faculty),clone(volunteers),{...settings,targetCount:2}));
  assert.match(csv,/"status","name","usn","cgpa","section","volunteer","faculty_name","faculty_id","subject","faculty_capacity","reason"/);
  assert.match(csv,/"assigned"/);
  assert.match(csv,/"excluded"/);
  assert.match(csv,/"not_selected"/);
});
