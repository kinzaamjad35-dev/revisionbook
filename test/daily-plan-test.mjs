// Daily topic-limited study plans: scheduling, progress, adaptation and access.
import http from 'node:http';
import crypto from 'node:crypto';

process.env.AI_PROVIDER = 'mock'; process.env.AI_ALLOW_MOCK = '1';
delete process.env.GEMINI_API_KEY; delete process.env.DATABASE_URL;
const ADMIN = 'trial-admin@demo.test';
process.env.ADMIN_EMAILS = ADMIN + ',trial-admin2@demo.test';
process.env.DEMO_ADMIN_PASSWORD ||= crypto.randomBytes(12).toString('hex');
process.env.SERVER_SECRET ||= crypto.randomBytes(32).toString('hex');
process.env.CONTENT_DIR ||= new URL('../data', import.meta.url).pathname;

const { default: handler } = await import('../server/app.mjs');
const { q } = await import('../server/db.mjs');
const srv = http.createServer((req, res) => handler(req, res)).listen(0, '127.0.0.1');
await new Promise(r => srv.on('listening', r));
const BASE = 'http://127.0.0.1:' + srv.address().port;
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('PASS', msg); } else { fail++; console.log('FAIL', msg); } };
async function call(path, { token, body, method } = {}) {
  const h = {};
  if (token) h.Authorization = 'Bearer ' + token;
  if (body) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, j };
}
const rnd = crypto.randomBytes(3).toString('hex');
async function signup(email) {
  const pw = crypto.randomBytes(9).toString('hex');
  const r = await call('/api/auth/signup', { body: { email, password: pw, name: 'Trial Test' } });
  if (r.j && r.j.token) return r.j.token;
  return (await call('/api/auth/login', { body: { email, password: pw } })).j.token;
}
let exitCode = 0;
try {
  const { buildSchedule, adaptPlan, addDays, dateAt, weekday } = await import('../server/study-plan.mjs');
  const { topicOf } = await import('../server/study.mjs');
  const daysOf = (p) => (p?.weeks || []).flatMap(w => w.days || []);
  const sessionsOf = (p) => daysOf(p).flatMap(d => d.sessions || []);
  const weekly = (p) => p.weeks.map(w => w.days.reduce((n, d) => n + d.sessions.reduce((a, s) => a + s.minutes, 0), 0));
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const items = () => [
    { subject:'maths', topic:'G-angles/polygons', name:'Polygons', rag:'red', count:40, grade:5 },
    { subject:'maths', topic:'S-cumfreq/box-plots', name:'Box plots', rag:'green', count:40, grade:5 },
    { subject:'maths', topic:'S-cumfreq/histograms', name:'Histograms', rag:'amber', count:40, grade:5 },
  ];
  const base = { start:'2027-01-01', exam:'2027-01-23', hours:7 };
  const planFrom = (o={}) => ({ version:2, start_date:o.start || base.start, exam_date:o.exam || base.exam, items:items(), tz:300, created_at:'2026-12-31T00:00:00Z', weeks:buildSchedule({ ...base, items:items(), ...o }) });
  const p = planFrom(), ds = daysOf(p), ss = sessionsOf(p);
  ok(ds.length === 22 && ds.every((d,i)=>d.date===addDays(base.start,i)) && ds.at(-1).date==='2027-01-22', 'scheduler: every exact date before the test');
  ok(same(weekly(p),[420,420,420,60]), 'scheduler: full weeks equal hours per week; final day is proportional ' + weekly(p));
  ok(ss.every(s=>s.kind==='mock'||['G-angles/polygons','S-cumfreq/box-plots','S-cumfreq/histograms'].includes(s.topic)), 'scheduler: only chosen topics');
  ok(ds.some(d=>d.rest) && ds.filter(d=>d.rest).every(d=>d.minutes===0), 'scheduler: rest days in a long plan');
  ok(ss.some(s=>s.kind==='mistakes') && ds.at(-1).sessions.some(s=>s.kind==='mock'), 'scheduler: mistake review and final timed mock');
  const time = (topic) => ss.filter(s=>s.kind==='practice'&&s.topic===topic).reduce((n,s)=>n+s.minutes,0);
  ok(time('G-angles/polygons')>time('S-cumfreq/histograms') && time('S-cumfreq/histograms')>time('S-cumfreq/box-plots'), 'scheduler: red and amber get more time than green');
  const sized = planFrom({items:[
    {subject:'maths',topic:'large',name:'Large',rag:'grey',count:100,grade:8},
    {subject:'maths',topic:'small',name:'Small',rag:'grey',count:3,grade:2}]});
  const stime=t=>sessionsOf(sized).filter(s=>s.kind==='practice'&&s.topic===t).reduce((n,s)=>n+s.minutes,0);
  ok(stime('large')>stime('small'),'scheduler: larger and harder topics get more time');
  const selectedDays=planFrom({weekdays:[1,3,5],hours:6.5});
  ok(daysOf(selectedDays).every(d=>[1,3,5].includes(weekday(d.date))||!d.sessions.length) && weekly(selectedDays).slice(0,3).every(n=>n===390),'scheduler: chosen weekdays and fractional hours');

  const adaptive=planFrom();
  const totals=weekly(adaptive);
  const wrong=Array.from({length:5},(_,i)=>({id:i+1,subject:'maths',topic:'S-cumfreq/box-plots',correct:i===0,ts:new Date('2027-01-01T08:00:00Z')}));
  adaptPlan(adaptive,{today:'2027-01-01',attempts:wrong});
  const catchups=()=>daysOf(adaptive).flatMap(d=>d.sessions.filter(s=>s.kind==='catchup').map(s=>({...s,date:d.date})));
  ok(catchups().length===1 && catchups()[0].topic==='S-cumfreq/box-plots' && catchups()[0].review_mistakes && catchups()[0].date>'2027-01-01' && catchups()[0].date<base.exam,'adaptation: weak sub-topic gets a catch-up with mistake review');
  adaptPlan(adaptive,{today:'2027-01-01',attempts:wrong});
  ok(catchups().length===1,'adaptation: reopening does not duplicate catch-up');
  adaptPlan(adaptive,{today:'2027-01-04',attempts:wrong});
  ok(daysOf(adaptive)[0].missed && daysOf(adaptive)[0].rolled_to && daysOf(adaptive).some(d=>d.date>='2027-01-04'&&d.sessions.some(s=>s.rolled_from)),'adaptation: missed days roll forward');
  ok(same(weekly(adaptive),totals),'adaptation: weekly hours stay unchanged');
  const beforeAgain=JSON.stringify(adaptive);
  adaptPlan(adaptive,{today:'2027-01-04',attempts:wrong});
  ok(beforeAgain===JSON.stringify(adaptive),'adaptation: rolling forward happens only once');
  const healthy=planFrom();
  adaptPlan(healthy,{today:'2027-01-01',attempts:wrong.map(a=>({...a,correct:true}))});
  ok(!sessionsOf(healthy).some(s=>s.kind==='catchup'),'adaptation: good results do not add catch-up');

  const email='plan-'+rnd+'@demo.test';
  const A=await signup(email);
  const uid=(await call('/api/me',{token:A})).j.user.id;
  const other=await signup('plan-other-'+rnd+'@demo.test');
  const today=dateAt(Date.now(),300);
  const chosen={'maths':['G-angles/polygons','S-cumfreq/box-plots']};
  const req={daily:true,subjects:['maths','biology'],topics:chosen,start_date:today,exam_date:addDays(today,21),hours_per_week:7,tz:300};
  const made=await call('/api/study/plan',{token:A,body:req});
  ok(made.status===200 && made.j.plan?.version===2,'API: creates a daily plan '+(made.status!==200?JSON.stringify(made.j):''));
  let P=made.j.plan;
  ok(same(P.subjects,['maths']) && sessionsOf(P).filter(s=>s.kind!=='mock').every(s=>chosen.maths.includes(s.topic)) && sessionsOf(P).some(s=>s.topic==='G-angles/polygons') && sessionsOf(P).some(s=>s.topic==='S-cumfreq/box-plots'),'API: only selected sub-topics');
  ok(weekly(P).every(n=>n===420),'API: each week has exactly seven hours');
  const saved=(await call('/api/study/plan',{token:A})).j.plan;
  ok(saved && saved.version===2 && daysOf(saved).length===21,'API: daily plan saves and reloads');
  const mock=sessionsOf(P).find(s=>s.kind==='mock');
  ok(mock && mock.topics.every(t=>chosen.maths.includes(t)),'API: timed mock is limited to chosen topics');
  const mp=await call('/api/study/mock/custom',{token:A,body:{subject:'maths',tier:mock.tier,topics:mock.topics,minutes:60,action:'preview'}});
  ok(mp.status===200,'API: prefilled mock can be built');
  ok((await call('/api/study/plan',{token:A,body:{...req,topics:{maths:['not-a-topic']}}})).status===400,'API: unknown topic rejected');
  ok((await call('/api/study/plan',{token:A,body:{...req,exam_date:today}})).status===400,'API: test on start date rejected');
  ok((await call('/api/study/plan',{token:A,body:{...req,weekdays:[]}})).status===400,'API: no study days rejected');

  const parent=await call('/api/study/plan',{token:A,body:{...req,topics:{maths:['S-cumfreq']}}});
  ok(parent.status===200 && sessionsOf(parent.j.plan).filter(s=>s.topic).every(s=>s.topic.startsWith('S-cumfreq/')) && new Set(sessionsOf(parent.j.plan).filter(s=>s.topic).map(s=>s.topic)).size===3,'API: parent topic splits into cumulative frequency, box plots and histograms');

  const biology=(await call('/api/study/plan/topics?subject=biology',{token:A})).j;
  const bt=biology.topics[0].id;
  const bp=await call('/api/study/plan',{token:A,body:{...req,subjects:['biology','maths'],topics:{biology:[bt]}}});
  ok(bp.status===200 && same(bp.j.plan.subjects,['biology']) && sessionsOf(bp.j.plan).filter(s=>s.topic).every(s=>s.topic===bt),'API: other subject banks use selected topics');
  const all=await call('/api/study/plan',{token:A,body:{...req,subjects:['maths'],topics:{},start_date:addDays(today,2),exam_date:addDays(today,9)}});
  ok(all.status===200 && all.j.plan.start_date===addDays(today,2) && new Set(sessionsOf(all.j.plan).filter(s=>s.topic).map(s=>s.topic.split('/')[0])).size>5,'API: no selected topics includes all topics, from a chosen start date');
  ok((await call('/api/study/plan/topics?subject=maths&student='+uid,{token:other})).status===403,'API: another student cannot read topics');

  const FULL=JSON.parse((await import('node:fs')).readFileSync(new URL('../data/original_questions.json',import.meta.url),'utf8'));
  const poly=FULL.find(x=>topicOf(x)==='G-angles/polygons');
  const small=await call('/api/study/plan',{token:A,body:{...req,subjects:['maths'],topics:{maths:['G-angles/polygons']},hours_per_week:1,exam_date:addDays(today,7)}});
  const first=daysOf(small.j.plan)[0];
  for(let i=0;i<first.sessions[0].target;i++) await call('/api/study/attempt',{token:A,body:{subject:'maths',question_id:poly.id,correct:true}});
  P=(await call('/api/study/plan',{token:A})).j.plan;
  ok(daysOf(P)[0].done && daysOf(P)[0].auto && daysOf(P)[0].sessions[0].done===first.sessions[0].target,'progress: reaching the question target marks the day done');
  const untick=await call('/api/study/plan/day',{token:A,body:{date:first.date,done:false}});
  ok(untick.status===200 && !daysOf(untick.j.plan)[0].done,'manual: student can untick a day');
  const nextDay=daysOf(P).find(d=>d.date>today&&d.sessions.length);
  const tick=await call('/api/study/plan/day',{token:A,body:{date:nextDay.date,done:true}});
  ok(tick.status===200 && daysOf((await call('/api/study/plan',{token:A})).j.plan).find(d=>d.date===nextDay.date).done,'manual: ticks persist');
  await call('/api/study/plan/day',{token:other,body:{date:nextDay.date,done:false,student:uid}});
  ok(daysOf((await call('/api/study/plan',{token:A})).j.plan).find(d=>d.date===nextDay.date).done,'manual: another user cannot change the day');

  await call('/api/study/plan',{token:A,body:req});
  for(let i=0;i<5;i++) await call('/api/study/attempt',{token:A,body:{subject:'maths',question_id:poly.id,correct:false}});
  P=(await call('/api/study/plan',{token:A})).j.plan;
  ok(sessionsOf(P).filter(s=>s.kind==='catchup'&&s.topic==='G-angles/polygons').length===1 && weekly(P).every(n=>n===420),'API: opening adapts to recent wrong attempts without changing hours');
  const rebuilt=await call('/api/study/plan',{token:A,body:req});
  ok(rebuilt.status===200 && sessionsOf(rebuilt.j.plan).some(s=>s.kind==='catchup'&&s.topic==='G-angles/polygons'),'API: regenerating includes catch-up for weak sub-topics');

  const tutorEmail='plan-tutor-'+rnd+'@demo.test';
  const TT=await signup(tutorEmail);
  const tid=(await call('/api/me',{token:TT})).j.user.id;
  await q("insert into kms.entitlements(user_id,plan,role,subjects) values($1,'tutor','tutor','[\"*\"]'::jsonb) on conflict(user_id) do update set plan='tutor',role='tutor',subjects='[\"*\"]'::jsonb,expires_at=null",[tid]);
  ok((await call('/api/study/plan',{token:TT,body:{...req,student:uid}})).status===403,'tutor: cannot plan for a student before sharing');
  await q('insert into kms.tutor_shares(tutor_id,student_id) values($1,$2)',[tid,uid]);
  const tutorPlan=await call('/api/study/plan',{token:TT,body:{...req,student:uid}});
  ok(tutorPlan.status===200 && tutorPlan.j.plan.made_by==='tutor','tutor: makes a selected-topic plan for a shared student');
  ok((await call('/api/study/plan/topics?subject=maths&student='+uid,{token:TT})).status===200,"tutor: reads the shared student's topics");

  const legacy={subjects:['maths'],hours_per_week:5,exam_date:addDays(today,7),weeks:[{week:1,starts:today,sessions:[{kind:'practice',subject:'maths',topic:'G-angles',title:'Angles',minutes:45}]}],made_by:'student'};
  await q('update kms.study_plans set plan=$2::jsonb where user_id=$1',[uid,JSON.stringify(legacy)]);
  ok((await import('node:util')).isDeepStrictEqual((await call('/api/study/plan',{token:A})).j.plan,legacy),'legacy saved plan remains unchanged');

  await q("insert into kms.entitlements(user_id,plan,expires_at) values($1,'s1',now()-interval '1 day') on conflict(user_id) do update set plan='s1',subjects='[\"maths\"]'::jsonb,expires_at=now()-interval '1 day'",[uid]);
  const free=await call('/api/study/plan',{token:A,body:{...req,topics:{}}});
  ok(free.status===200 && free.j.plan.preview && free.j.plan.weeks.length===1 && same(free.j.plan.subjects,['maths']),'free: one-week Maths preview '+(free.status!==200?JSON.stringify(free.j):''));
  await q("update kms.entitlements set plan='free',expires_at=null where user_id=$1",[uid]);
  await q("update kms.users set created_at=now()-interval '15 days' where id=$1",[uid]);
  for(const [path,body] of [['/api/study/plan',req],['/api/study/plan'],['/api/study/plan/topics?subject=maths'],['/api/study/plan/day',{date:today,done:true}]]){
    const r=await call(path,{token:A,body});
    ok(r.status===402 && r.j?.code==='TRIAL_EXPIRED','expired trial blocked: '+path);
  }
} catch(e){fail++;console.log('FAIL exception',e&&e.stack||e);}
console.log(pass+' passed, '+fail+' failed');
srv.close();process.exit(fail?1:0);
