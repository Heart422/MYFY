// ===== Configuración de Firebase (Realtime Database) =====
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCBxpD502v8VztpxcEnZWvuWrpdZ2eYIvc",
  authDomain: "myfy-a62c4.firebaseapp.com",
  databaseURL: "https://myfy-a62c4-default-rtdb.firebaseio.com", // verifica en Realtime Database
  projectId: "myfy-a62c4",
  storageBucket: "myfy-a62c4.firebasestorage.app",
  messagingSenderId: "611734972379",
  appId: "1:611734972379:web:96085cbf6336c0de39a9fe"
};
const SDK = 'https://www.gstatic.com/firebasejs/11.0.2/';

// ===== Datos locales =====
const KEY = 'finanzas.v1', KCOD = 'finanzas.codigo', KPEND = 'finanzas.pendientes';
const CATS = {
  g: [['Alimentación','🛒'],['Transporte','🚌'],['Vivienda','🏠'],['Servicios','💡'],['Salud','💊'],['Educación','📚'],['Entretenimiento','🎬'],['Ropa','👕'],['Deudas','💳'],['Otros','📦']],
  i: [['Salario','💼'],['Extra','⭐'],['Ventas','🏷️'],['Otros','💰']]
};
const COLORS = ['#6366f1','#f59e0b','#10b981','#ef4444','#06b6d4','#8b5cf6','#ec4899','#84cc16','#f97316','#64748b'];
const fmt = new Intl.NumberFormat('es-CO', {style:'currency', currency:'COP', maximumFractionDigits:0});
const $ = s => document.querySelector(s);

let movs = leer(KEY, []);
let pend = leer(KPEND, []);     // cambios aún no confirmados por Firebase
let ym = hoy().slice(0,7);
let editId = null, tipo = 'g', cat = null;
let fb = null;                  // {put, del} cuando Firebase está listo

function leer(k, def){ try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } }
function guardarLocal(){ try { localStorage.setItem(KEY, JSON.stringify(movs)); } catch {} }
function guardarPend(){ try { localStorage.setItem(KPEND, JSON.stringify(pend.map(({enviado, ...r}) => r))); } catch {} }
function hoy(){ const d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function icon(t,c){ const f = CATS[t].find(k => k[0] === c); return f ? f[1] : '📦'; }
function cap(s){ return s.charAt(0).toUpperCase() + s.slice(1); }
function sum(a){ return a.reduce((t,x) => t + x.monto, 0); }
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); }
function estado(e){ $('#sync').textContent = {ok:'🟢', off:'🟠', err:'🔴'}[e] || '⚪'; }

// ===== Sincronización =====
function encolar(op){ pend.push(op); guardarPend(); enviar(); }
function enviar(){
  if (!fb) return;
  for (const op of pend){
    if (op.enviado) continue;
    op.enviado = true;
    (op.t === 'put' ? fb.put(op.m) : fb.del(op.id))
      .then(() => { pend = pend.filter(x => x !== op); guardarPend(); })
      .catch(() => { op.enviado = false; });
  }
}

async function conectar(){
  const codigo = localStorage.getItem(KCOD);
  if (!codigo){ pedirCodigo(); return; }
  try {
    const [{initializeApp}, {getDatabase, ref, onValue, set, remove}] =
      await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-database.js')]);
    const db = getDatabase(initializeApp(FIREBASE_CONFIG));
    const base = 'f_' + codigo + '/movs/';
    fb = { put: m => set(ref(db, base + m.id), m), del: id => remove(ref(db, base + id)) };
    enviar();

    let primera = true;
    onValue(ref(db, 'f_' + codigo + '/movs'), snap => {
      const remotos = Object.values(snap.val() || {});
      if (primera){
        primera = false;
        // Primera vez con este código: sube lo que ya había en este equipo
        if (!remotos.length && movs.length && !pend.length){ movs.forEach(m => encolar({t:'put', m})); return; }
      }
      movs = remotos;
      guardarLocal(); render(); estado('ok');
    }, err => {
      estado('err');
      if (String(err && (err.code || err.message)).toLowerCase().includes('permission')){
        localStorage.removeItem(KCOD);
        fb = null;
        pedirCodigo('Código incorrecto. Revisa que sea igual al de las reglas de Firebase (sin "f_").');
      } else toast('Error de conexión con Firebase');
    });
    onValue(ref(db, '.info/connected'), s => estado(s.val() ? 'ok' : 'off'));
  } catch {
    estado('off');   // sin internet al abrir: sigue funcionando con los datos locales
  }
}

function pedirCodigo(msg){
  if (msg) $('#codigoMsg').textContent = msg;
  $('#codigoInput').value = '';
  $('#codigo').showModal();
}
$('#codigo').addEventListener('cancel', e => e.preventDefault());   // no se puede cerrar sin código
$('#formCodigo').addEventListener('submit', e => {
  e.preventDefault();
  const c = $('#codigoInput').value.trim();
  if (!/^[A-Za-z0-9_-]{8,}$/.test(c)){ toast('Mínimo 8 caracteres: letras, números, - o _'); return; }
  localStorage.setItem(KCOD, c);
  $('#codigo').close();
  location.reload();
});
$('#cambiarCodigo').onclick = async () => {
  $('#menu').close();
  if (!(await preguntar('Se borrarán los datos de este equipo (los de Firebase se conservan). ¿Continuar?', 'Cambiar'))) return;
  [KCOD, KEY, KPEND].forEach(k => localStorage.removeItem(k));
  location.reload();
};

// ===== Pantalla principal =====
function render(){
  const [y,m] = ym.split('-').map(Number);
  $('#mes').textContent = cap(new Date(y, m-1, 1).toLocaleDateString('es-CO', {month:'long', year:'numeric'}));
  const del = movs.filter(x => x.fecha.startsWith(ym));
  const ing = sum(del.filter(x => x.tipo === 'i'));
  const gas = sum(del.filter(x => x.tipo === 'g'));
  const s = ing - gas;
  $('#ing').textContent = fmt.format(ing);
  $('#gas').textContent = fmt.format(gas);
  $('#saldo').textContent = fmt.format(s);
  $('#saldo').className = 'big ' + (s < 0 ? 'neg' : 'pos');

  const tot = {};
  del.filter(x => x.tipo === 'g').forEach(x => tot[x.cat] = (tot[x.cat] || 0) + x.monto);
  const arr = Object.entries(tot).sort((a,b) => b[1] - a[1]);
  const max = arr.length ? arr[0][1] : 1;
  $('#chart').innerHTML = arr.length ? arr.map(([c,v]) => {
    const i = CATS.g.findIndex(k => k[0] === c);
    return `<div class="bar"><div class="bl"><span>${icon('g',c)} ${esc(c)}</span><span>${fmt.format(v)} · ${Math.round(v/gas*100)}%</span></div>
      <div class="track"><div class="fill" style="width:${v/max*100}%;background:${COLORS[i < 0 ? 9 : i]}"></div></div></div>`;
  }).join('') : '<p class="empty">Sin gastos este mes</p>';

  const orden = [...del].sort((a,b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
  let html = '', dia = '';
  for (const x of orden){
    if (x.fecha !== dia){
      dia = x.fecha;
      html += `<div class="day">${cap(new Date(dia+'T00:00').toLocaleDateString('es-CO', {weekday:'long', day:'numeric', month:'short'}))}</div>`;
    }
    html += `<div class="item" data-id="${x.id}">
      <div class="ic">${icon(x.tipo, x.cat)}</div>
      <div class="it"><b>${esc(x.cat)}</b>${x.nota ? `<small>${esc(x.nota)}</small>` : ''}</div>
      <div class="amt ${x.tipo === 'i' ? 'pos' : 'neg'}">${x.tipo === 'i' ? '+' : '−'}${fmt.format(x.monto)}</div></div>`;
  }
  $('#lista').innerHTML = html || '<p class="empty">Aún no hay movimientos. Toca + para agregar.</p>';
}

// ===== Formulario =====
function renderChips(){
  $('#chips').innerHTML = CATS[tipo].map(([c,e]) =>
    `<button type="button" class="chip ${c === cat ? 'on' : ''}" data-c="${esc(c)}">${e} ${esc(c)}</button>`).join('');
}
function setTipo(t){
  tipo = t;
  document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  if (!CATS[t].some(c => c[0] === cat)) cat = CATS[t][0][0];
  renderChips();
}
function openForm(m){
  editId = m ? m.id : null;
  cat = m ? m.cat : null;
  $('#monto').value = m ? m.monto.toLocaleString('es-CO') : '';
  $('#fecha').value = m ? m.fecha : (ym === hoy().slice(0,7) ? hoy() : ym + '-01');
  $('#nota').value = m ? (m.nota || '') : '';
  $('#btnDel').hidden = !m;
  $('#formTitle').textContent = m ? 'Editar movimiento' : 'Nuevo movimiento';
  setTipo(m ? m.tipo : 'g');
  $('#sheet').showModal();
}
function preguntar(msg, si = 'Eliminar'){
  return new Promise(res => {
    $('#confirmMsg').textContent = msg;
    $('#cSi').textContent = si;
    $('#confirm').showModal();
    $('#cSi').onclick = () => { $('#confirm').close(); res(true); };
    $('#cNo').onclick = () => { $('#confirm').close(); res(false); };
  });
}

$('#add').onclick = () => openForm(null);
$('#btnCancel').onclick = () => $('#sheet').close();
document.querySelectorAll('.seg button').forEach(b => b.onclick = () => setTipo(b.dataset.t));
$('#chips').onclick = e => { const b = e.target.closest('.chip'); if (b){ cat = b.dataset.c; renderChips(); } };
$('#monto').addEventListener('input', e => {
  const d = e.target.value.replace(/\D/g, '');
  e.target.value = d ? Number(d).toLocaleString('es-CO') : '';
});
$('#lista').onclick = e => {
  const it = e.target.closest('.item');
  if (it) openForm(movs.find(x => x.id === Number(it.dataset.id)));
};
$('#form').addEventListener('submit', e => {
  e.preventDefault();
  const monto = Number($('#monto').value.replace(/\D/g, ''));
  if (!monto){ $('#monto').focus(); toast('Escribe un monto'); return; }
  const fecha = $('#fecha').value || hoy();
  const nota = $('#nota').value.trim();
  let m;
  if (editId){
    m = movs.find(x => x.id === editId);
    Object.assign(m, {tipo, monto, cat, fecha, nota});
  } else {
    m = {id: Date.now(), tipo, monto, cat, fecha, nota};
    movs.push(m);
  }
  guardarLocal();
  encolar({t:'put', m: {...m}});
  ym = fecha.slice(0,7);
  $('#sheet').close();
  render();
  toast(editId ? 'Movimiento actualizado' : 'Movimiento guardado');
});
$('#btnDel').onclick = async () => {
  const id = editId;
  $('#sheet').close();
  if (!(await preguntar('¿Eliminar este movimiento?'))) return;
  movs = movs.filter(x => x.id !== id);
  guardarLocal();
  encolar({t:'del', id});
  render(); toast('Movimiento eliminado');
};

// ===== Meses =====
function moverMes(n){
  const [y,m] = ym.split('-').map(Number);
  const d = new Date(y, m-1+n, 1);
  ym = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
  render();
}
$('#prev').onclick = () => moverMes(-1);
$('#next').onclick = () => moverMes(1);

// ===== Exportar / respaldo =====
async function compartir(nombre, texto, type){
  const file = new File([texto], nombre, {type});
  if (navigator.canShare && navigator.canShare({files:[file]})){
    try { await navigator.share({files:[file]}); return; }
    catch(e){ if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
$('#btnMenu').onclick = () => $('#menu').showModal();
$('#closeMenu').onclick = () => $('#menu').close();
$('#expCsv').onclick = () => {
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const filas = [...movs].sort((a,b) => a.fecha.localeCompare(b.fecha))
    .map(x => [x.fecha, x.tipo === 'i' ? 'Ingreso' : 'Gasto', q(x.cat), x.tipo === 'i' ? x.monto : -x.monto, q(x.nota || '')].join(';'));
  compartir('finanzas_' + hoy() + '.csv', '﻿Fecha;Tipo;Categoría;Monto;Nota\n' + filas.join('\n'), 'text/csv');
};
$('#expJson').onclick = () => compartir('respaldo_finanzas_' + hoy() + '.json', JSON.stringify(movs), 'application/json');
$('#impJson').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data)) throw new Error();
    const ids = new Set(movs.map(x => x.id));
    const nuevos = data.filter(x => x && x.id && x.fecha && x.monto && !ids.has(x.id));
    movs.push(...nuevos); guardarLocal();
    nuevos.forEach(m => encolar({t:'put', m}));
    render(); $('#menu').close(); toast(`Se restauraron ${nuevos.length} movimientos`);
  } catch { toast('No se pudo leer el archivo'); }
  e.target.value = '';
};

// ===== Instalación y modo sin internet =====
if (/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone && !localStorage.getItem('hintVisto')) $('#hint').hidden = false;
$('#hintX').onclick = () => { $('#hint').hidden = true; localStorage.setItem('hintVisto', '1'); };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

render();
conectar();
