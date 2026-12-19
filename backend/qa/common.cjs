'use strict';
// Regression fixtures are synthetic and must never target a real database.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const sharp = require('sharp');

const api = new URL(process.env.QA_API_BASE || 'http://127.0.0.1:3000');
const db = new URL(process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5433/home_service_qa');
if (process.env.QA_ALLOW_WRITE !== '1' || !['127.0.0.1', 'localhost'].includes(api.hostname) ||
    !['127.0.0.1', 'localhost'].includes(db.hostname) || db.pathname !== '/home_service_qa') {
  throw new Error('QA requires an explicit opt-in and a local disposable home_service_qa database/API.');
}
const pool = new Pool({ connectionString: db.toString() });
const tag = randomUUID().slice(0, 8);
const password = 'QA!' + randomUUID();
const nextPassword = 'QA-new!' + randomUUID();
const sql = async (query, params = []) => (await pool.query(query, params)).rows;
const one = async (query, params = []) => (await sql(query, params))[0];
async function initialize() {
  const row = await one('SELECT current_database() AS name');
  assert.equal(row.name, 'home_service_qa');
  await call('GET', '/categories', { expect: 200 });
}
async function call(method, path, { token, body, expect = 200 } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const response = await fetch(new URL(path, api), { method, headers, body, signal: AbortSignal.timeout(12000) });
  const accepted = Array.isArray(expect) ? expect : [expect];
  assert.ok(accepted.includes(response.status), method + ' ' + path + ': expected HTTP ' + accepted.join('/') + ', observed ' + response.status);
  const result = await response.json();
  if (response.ok) {
    assert.equal(result.message, 'success', 'success response envelope');
    return result.data;
  }
  return result;
}
async function login(user, pass = password) {
  const result = await call('POST', '/auth/login', { body: { email: user.email, password: pass }, expect: [200, 201] });
  assert.equal(typeof result.access_token, 'string');
  assert.equal(result.access_token.split('.').length, 3);
  return result.access_token;
}
async function user(role = 'client', options = {}) {
  const email = 'qa-' + randomUUID() + '@example.test';
  const hash = await bcrypt.hash(password, 4);
  return one('INSERT INTO users (name,email,password,role,is_email_verified,address,deleted_review_count,deleted_service_count) VALUES ($1,$2,$3,$4,true,$5,$6,$7) RETURNING id,email,role',
    ['QA ' + tag, email, hash, role, options.address || 'QA Sfax ' + tag, options.reviews || 0, options.services || 0]);
}
async function profile(u, state = 'approved', rejectedAt = null) {
  return one('INSERT INTO prestataire_profiles (user_id,title,bio,application_status,doc_validation,rejected_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,application_status',
    [u.id, 'QA prestataire', 'Synthetic QA fixture', state, state === 'approved', rejectedAt]);
}
async function provider(options = {}) {
  const u = await user('prestataire', options);
  await profile(u);
  return u;
}
async function category() {
  const c = await one('INSERT INTO categories (name) VALUES ($1) RETURNING id', ['QA-' + randomUUID()]);
  const sc = await one('INSERT INTO sous_categories (category_id,name) VALUES ($1,$2) RETURNING id', [c.id, 'QA sous-catégorie']);
  return { id: c.id, sub: sc.id };
}
async function service(p, { sub = null, price = 50, status = 'active', deleted = false } = {}) {
  return one('INSERT INTO services (prestataire_id,sous_category_id,title,description,price,status,deleted_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,prestataire_id,status',
    [p.id, sub, 'QA ' + randomUUID(), 'Synthetic fixture', price, status, deleted ? new Date() : null]);
}
async function request(client, s, status = 'pending') {
  return one('INSERT INTO service_requests (service_id,client_id,prestataire_id,status,client_message) VALUES ($1,$2,$3,$4,$5) RETURNING id,status',
    [s.id, client.id, s.prestataire_id, status, 'QA fixture']);
}
async function review(client, requestId, deleted = false) {
  return one('INSERT INTO reviews (service_request_id,client_id,score,commentaire,deleted_at) VALUES ($1,$2,5,$3,$4) RETURNING id',
    [requestId, client.id, 'QA fixture', deleted ? new Date() : null]);
}
async function application() {
  const form = new FormData();
  form.set('title', 'Plombier QA'); form.set('bio', 'Justificatif de test fictif');
  form.set('doc_types', 'certificate');
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#ffffff' } }).png().toBuffer();
  form.set('documents', new Blob([png], { type: 'image/png' }), 'fixture.png');
  return form;
}
function serviceForm(fields) { const f = new FormData(); for (const [k,v] of Object.entries(fields)) f.set(k, String(v)); return f; }
module.exports = { assert, randomUUID, pool, sql, one, initialize, call, login, user, profile, provider, category, service, request, review, application, serviceForm, password, nextPassword, tag };
