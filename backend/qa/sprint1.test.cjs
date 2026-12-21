'use strict';
const { test, before, after } = require('node:test');
const { assert, pool, sql, one, initialize, call, login, user, profile, provider, category, application, serviceForm, randomUUID, password, nextPassword } = require('./common.cjs');
before(initialize);
after(() => pool.end());

test('SNY-17 / SNY-5 - inscription, vérification, unicité', async () => {
  const email = 'qa-' + randomUUID() + '@example.test';
  const body = { name: 'QA inscription', email, password };
  const registered = await call('POST', '/auth/register', { body, expect: 201 });
  const u = await one('SELECT is_email_verified FROM users WHERE id=$1', [registered.id]);
  assert.equal(u.is_email_verified, false);
  const record = await one("SELECT token,used FROM email_tokens WHERE user_id=$1 AND type='verification' AND expires_at>now()", [registered.id]);
  assert.ok(record && !record.used, 'valid confirmation token was issued');
  const verified = await call('GET', '/auth/verify-email?token=' + encodeURIComponent(record.token));
  assert.equal(verified.verified, true);
  assert.equal((await one('SELECT is_email_verified FROM users WHERE id=$1',[registered.id])).is_email_verified, true);
  await call('POST', '/auth/register', { body, expect: 400 });
  assert.equal(Number((await one('SELECT count(*) FROM users WHERE email=$1',[email])).count), 1);
});

test('SNY-18 / SNY-6 - connexion et isolation des rôles', async () => {
  const client = await user();
  const token = await login(client);
  assert.equal((await call('GET', '/users/me', { token })).role, 'client');
  await call('GET', '/admin/users', { token, expect: [401,403] });
});

test('SNY-20 / SNY-6 - mauvais mot de passe', async () => {
  const client = await user();
  const denied = await call('POST', '/auth/login', { body: { email: client.email, password: 'incorrect' }, expect: 401 });
  assert.equal(denied.data?.access_token, undefined);
  await login(client);
});

test('SNY-21 / SNY-7 - réinitialisation valide', async () => {
  const client = await user();
  const sent = await call('POST', '/auth/forgot-password', { body: { email: client.email }, expect: [200,201] });
  assert.equal(sent.sent, true);
  const record = await one("SELECT token FROM email_tokens WHERE user_id=$1 AND type='password_reset' AND NOT used AND expires_at>now()", [client.id]);
  assert.ok(record);
  const result = await call('POST', '/auth/reset-password', { body: { token: record.token, password: nextPassword }, expect: [200,201] });
  assert.equal(result.updated, true);
  await call('POST', '/auth/login', { body: { email: client.email, password }, expect: 401 });
  await login(client, nextPassword);
});

test('SNY-19 / SNY-7 - jetons expiré et déjà consommé', async () => {
  const client = await user();
  for (const [expires, used] of [[new Date(Date.now()-1000),false],[new Date(Date.now()+60000),true]]) {
    const token = randomUUID();
    await sql("INSERT INTO email_tokens (user_id,token,type,expires_at,used) VALUES ($1,$2,'password_reset',$3,$4)", [client.id,token,expires,used]);
    await call('POST', '/auth/reset-password', { body: { token, password: nextPassword }, expect: 400 });
  }
  await login(client);
});

test('SNY-24 / SNY-8 - dépôt candidature et consultation', async () => {
  const client = await user(); const token = await login(client);
  const result = await call('POST', '/prestataires/application', { token, body: await application(), expect: 201 });
  assert.equal(result.profile.application_status, 'pending');
  const p = await call('GET', '/prestataires/me/profile', { token });
  assert.equal(p.application_status, 'pending');
  assert.equal(p.title, 'Plombier QA');
  assert.equal(p.documents.length, 1);
});

test('SNY-22 / SNY-8 - seuil de 48 heures (avant et à partir du seuil)', async () => {
  const early = await user(), boundary = await user();
  const a = await profile(early,'rejected',new Date(Date.now()-(48*3600-60)*1000));
  await profile(boundary,'rejected',new Date(Date.now()-48*3600*1000));
  const denied = await call('POST', '/prestataires/application', { token: await login(early), body: await application(), expect: 400 });
  assert.equal(denied.error.message, 'Reapplication cooldown is 48 hours');
  assert.ok(denied.error.remaining_seconds > 0 && denied.error.remaining_seconds <= 60);
  assert.equal(denied.error.retry_at, new Date(new Date((await one('SELECT rejected_at FROM prestataire_profiles WHERE id=$1',[a.id])).rejected_at).getTime() + 48*3600*1000).toISOString());
  assert.equal((await one('SELECT application_status FROM prestataire_profiles WHERE id=$1',[a.id])).application_status,'rejected');
  const again = await call('POST','/prestataires/application',{token:await login(boundary),body:await application(),expect:201});
  assert.equal(again.profile.application_status,'pending');
  assert.equal(again.profile.reapplication_count,1);
});

test('SNY-25 / SNY-9 - approbation et rejet réservés à l’administration', async () => {
  const admin=await user('admin'), a=await user(), b=await user();
  const pA=await profile(a,'pending'), pB=await profile(b,'pending');
  const c=await login(a), token=await login(admin);
  await call('PATCH','/admin/prestataires/'+pA.id+'/approve',{token:c,expect:[401,403]});
  assert.equal((await one('SELECT application_status FROM prestataire_profiles WHERE id=$1',[pA.id])).application_status,'pending');
  await call('PATCH','/admin/prestataires/'+pA.id+'/approve',{token});
  assert.equal((await one('SELECT role FROM users WHERE id=$1',[a.id])).role,'prestataire');
  assert.equal((await one('SELECT application_status FROM prestataire_profiles WHERE id=$1',[pA.id])).application_status,'approved');
  await call('PATCH','/admin/prestataires/'+pB.id+'/reject',{token,body:{reason:'QA synthetic rejection'}});
  const rejected=await one('SELECT application_status,rejected_at,rejection_reason FROM prestataire_profiles WHERE id=$1',[pB.id]);
  assert.equal(rejected.application_status,'rejected');
  assert.ok(rejected.rejected_at); assert.equal(rejected.rejection_reason,'QA synthetic rejection');
});

test('SNY-23 / SNY-10 - publication, modification propriétaire et pause', async () => {
  const p=await provider(), other=await provider(), cat=await category();
  const token=await login(p), otherToken=await login(other);
  const result=await call('POST','/services',{token,body:serviceForm({title:'QA service',description:'Synthetic QA',price:50,sous_category_id:cat.sub}),expect:201});
  const listing=await call('GET','/services?categoryId='+cat.id);
  assert.ok(listing.data.some(s=>s.id===result.id));
  await call('PATCH','/services/'+result.id,{token,body:serviceForm({price:60})});
  await call('PATCH','/services/'+result.id,{token:otherToken,body:serviceForm({price:90}),expect:403});
  assert.equal(Number((await one('SELECT price FROM services WHERE id=$1',[result.id])).price),60);
  await call('DELETE','/services/'+result.id+'?mode=pause',{token});
  assert.ok(!(await call('GET','/services?categoryId='+cat.id)).data.some(s=>s.id===result.id));
});

test('SNY-22 / SNY-8 - horloge figee exactement a 48h (service compile)', async (t) => {
  require('reflect-metadata');
  const { PrestatairesService } = require('../dist/prestataires/prestataires.service.js');
  const { BadRequestException } = require('@nestjs/common');
  const rejectedAt = new Date('2026-01-01T00:00:00Z');
  const threshold = rejectedAt.getTime() + 48 * 3600 * 1000;
  const makeFixture = () => {
    const profile = { id:'fixture', user_id:'client', application_status:'rejected',
      rejected_at:rejectedAt, reapplication_count:0, rejection_reason:'QA' };
    const saved = [];
    const repo = { findOne: async () => profile, save: async (p) => { saved.push({...p}); return p; } };
    const documents = { delete:async()=>{}, create:(d)=>d, save:async(d)=>d };
    const files = { saveDocument: async()=>({url:'/uploads/qa-fixture.png'}) };
    return { profile, saved, service:new PrestatairesService(repo,documents,files) };
  };
  const clock = t.mock.method(Date, 'now', () => threshold - 60_000);
  const early = makeFixture();
  const dto = {title:'QA',bio:'QA fixture',doc_types:['certificate']};
  const documents = [{originalname:'fixture.png'}];
  await assert.rejects(early.service.submitApplication('client',dto,documents), error => {
    assert.ok(error instanceof BadRequestException);
    assert.equal(error.getStatus(),400);
    assert.equal(error.getResponse().message,'Reapplication cooldown is 48 hours');
    assert.equal(error.getResponse().retry_at,new Date(threshold).toISOString());
    assert.equal(error.getResponse().remaining_seconds,60);
    return true;
  });
  assert.equal(early.profile.application_status,'rejected');
  assert.equal(early.saved.length,0);
  clock.mock.mockImplementation(() => threshold);
  const exact = makeFixture();
  const result = await exact.service.submitApplication('client',dto,documents);
  assert.equal(result.mode,'reapply');
  assert.equal(result.profile.application_status,'pending');
  assert.equal(result.profile.reapplication_count,1);
  assert.equal(exact.saved.length,1);
});
