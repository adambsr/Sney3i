'use strict';
const { test, before, after } = require('node:test');
const { assert, randomUUID, pool, one, initialize, call, login, user, provider, category, service, request, review, tag } = require('./common.cjs');
before(initialize);
after(() => pool.end());

test('SNY-27 / SNY-11 - filtre région/catégorie, ordre prix, résultat vide (API)', async () => {
  const p=await provider({address:'Sfax '+tag}), p2=await provider({address:'Tunis '+tag}), c=await category(), other=await category();
  const a=await service(p,{sub:c.sub,price:20}), b=await service(p,{sub:c.sub,price:50});
  await service(p2,{sub:c.sub,price:10}); await service(p,{sub:other.sub,price:15}); await service(p,{sub:c.sub,status:'paused',price:5});
  const q='?categoryId='+c.id+'&region='+encodeURIComponent('Sfax '+tag);
  const result=await call('GET','/services'+q+'&sortBy=price&order=asc');
  assert.deepEqual(result.data.map(x=>x.id),[a.id,b.id]);
  assert.equal(result.total,2);
  const empty=await call('GET','/services?categoryId='+c.id+'&region='+randomUUID());
  assert.deepEqual(empty.data,[]); assert.equal(empty.total,0);
});

test('SNY-29 / SNY-12 - création et historique', async () => {
  const c=await user(), p=await provider(), s=await service(p), token=await login(c);
  const result=await call('POST','/service-requests',{token,body:{service_id:s.id,client_message:'Intervention QA'},expect:201});
  assert.equal(result.status,'pending'); assert.equal(result.client_id,c.id); assert.equal(result.service_id,s.id);
  const history=await call('GET','/service-requests/history',{token});
  assert.ok(history.some(r=>r.id===result.id&&r.status==='pending'));
});

test('SNY-28 / SNY-12 - demande service inexistant', async () => {
  const c=await user(), token=await login(c);
  const before=await call('GET','/service-requests/history',{token});
  await call('POST','/service-requests',{token,body:{service_id:randomUUID(),client_message:'QA'},expect:404});
  const after=await call('GET','/service-requests/history',{token});
  assert.deepEqual(after,before);
});

test('SNY-26 / SNY-13 - transitions pending, accepted, in_progress, done', async () => {
  const c=await user(), p=await provider(), s=await service(p), r=await request(c,s), token=await login(p);
  for (const status of ['accepted','in_progress','done']) {
    const updated=await call('PATCH','/service-requests/'+r.id+'/transition',{token,body:{status}});
    assert.equal(updated.status,status);
  }
  const history=await call('GET','/service-requests/history',{token:await login(c)});
  assert.ok(history.some(x=>x.id===r.id&&x.status==='done'));
});

test('SNY-30 / SNY-13 - annulation terminale et transition interdite', async () => {
  const c=await user(), p=await provider(), s=await service(p), r=await request(c,s);
  const route='/service-requests/'+r.id+'/transition';
  const cancelled=await call('PATCH',route,{token:await login(c),body:{status:'cancelled'}});
  assert.equal(cancelled.status,'cancelled');
  await call('PATCH',route,{token:await login(p),body:{status:'accepted'},expect:400});
  assert.equal((await one('SELECT status FROM service_requests WHERE id=$1',[r.id])).status,'cancelled');
});

test('SNY-31 / SNY-14 - avis valide, doublon et état non éligible', async () => {
  const c=await user(), p=await provider(), s=await service(p), done=await request(c,s,'done'), pending=await request(c,s), token=await login(c);
  const body={service_request_id:done.id,score:5,commentaire:'QA'};
  const created=await call('POST','/reviews',{token,body,expect:201});
  assert.equal(created.score,5);
  await call('POST','/reviews',{token,body:{...body,score:4},expect:400});
  await call('POST','/reviews',{token,body:{...body,service_request_id:pending.id},expect:400});
  assert.equal(Number((await one('SELECT count(*) FROM reviews WHERE service_request_id=$1',[done.id])).count),1);
  assert.equal(Number((await one('SELECT count(*) FROM reviews WHERE service_request_id=$1',[pending.id])).count),0);
});

test('SNY-33 / SNY-14 - notes 0, 1, 5 et 6', async () => {
  const c=await user(), p=await provider(), s=await service(p), token=await login(c);
  for (const score of [1,5,0,6]) {
    const r=await request(c,s,'done'); const valid=score>=1&&score<=5;
    const result=await call('POST','/reviews',{token,body:{service_request_id:r.id,score,commentaire:'QA score'},expect:valid?201:400});
    if(valid) assert.equal(result.score,score);
    else assert.equal(Number((await one('SELECT count(*) FROM reviews WHERE service_request_id=$1',[r.id])).count),0);
  }
});

test('SNY-32 / SNY-15 - signalement à cible unique et marquage vu', async () => {
  const c=await user(), admin=await user('admin'), p=await provider(), s=await service(p), r=await request(c,s,'done'), rv=await review(c,r.id);
  const token=await login(c);
  const created=await call('POST','/reports',{token,body:{service_id:s.id,comment:'QA report'},expect:201});
  assert.equal(created.status,'unseen');
  await call('POST','/reports',{token,body:{service_id:s.id,review_id:rv.id,comment:'QA two targets'},expect:400});
  await call('POST','/reports',{token,body:{comment:'QA no target'},expect:400});
  const updated=await call('PATCH','/reports/'+created.id+'/seen',{token:await login(admin)});
  assert.equal(updated.status,'seen');
});

test('SNY-34 / SNY-16 - seuils suspension et invalidation de l’accès (API/DB)', async () => {
  const p=await provider({services:1}), c=await user(), reviewClient=await user('client',{reviews:4}), admin=await user('admin');
  const token=await login(admin), pToken=await login(p);
  await service(p,{deleted:true});
  const second=await service(p), third=await service(p), remaining=await service(p);
  const pending=await request(c,remaining,'pending'), accepted=await request(c,remaining,'accepted');
  const remove=(id)=>call('DELETE','/admin/services/'+id,{token,body:{reason:'QA synthetic removal'}});
  assert.equal((await remove(second.id)).suspended,false);
  assert.equal((await remove(third.id)).suspended,true);
  assert.equal((await one('SELECT is_suspended FROM users WHERE id=$1',[p.id])).is_suspended,true);
  assert.equal((await one('SELECT status FROM services WHERE id=$1',[remaining.id])).status,'suspended');
  for(const r of [pending,accepted]) assert.equal((await one('SELECT status FROM service_requests WHERE id=$1',[r.id])).status,'cancelled');
  await call('GET','/users/me',{token:pToken,expect:403});
  const p2=await provider(), s2=await service(p2), r2=await request(reviewClient,s2,'done');
  for(let i=0;i<4;i++){const r=await request(reviewClient,s2,'done'); await review(reviewClient,r.id,true);}
  const rv=await review(reviewClient,r2.id);
  const deleted=await call('DELETE','/admin/reviews/'+rv.id,{token,body:{reason:'QA synthetic removal'}});
  assert.equal(deleted.suspended,true);
  assert.equal((await one('SELECT is_suspended FROM users WHERE id=$1',[reviewClient.id])).is_suspended,true);
});
