// Service worker ของเว็บแอป (ติดตั้งลงคอม/มือถือได้ และใช้งานได้เมื่อไม่มีเน็ต)
// - หน้าเว็บ/ไฟล์ในเว็บเดียวกัน: ดึงจากเน็ตก่อนเสมอ ถ้าออฟไลน์ใช้สำเนาที่เก็บไว้
// - ข้อมูลจาก Supabase (sheet_snapshots): ดึงจากเน็ตก่อนเสมอ (ข้อมูลสด) แล้วเก็บสำเนาล่าสุดไว้
//   ถ้าออฟไลน์ส่งสำเนาล่าสุดให้ พร้อม header X-ACP-Offline = เวลาที่บันทึกสำเนา (หน้าเว็บแสดงแถบแจ้ง)
// - ไลบรารี cdnjs / ฟอนต์ Google / รูปปุ่ม LINE: URL ระบุเวอร์ชันแล้ว ใช้สำเนาในเครื่องก่อน
const SHELL = 'acp-shell-v2', DATA = 'acp-data-v1', LIBS = 'acp-libs-v1';
const KEEP = [SHELL, DATA, LIBS];
// ไลบรารีที่ใช้ทำรายงาน/Excel — เก็บไว้ตั้งแต่ติดตั้ง เพื่อให้สร้างรายงานได้ตอนออฟไลน์
const PRELOAD_LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js',   // สไลด์เสนอ คกก. (ไม่มีบน cdnjs)
];
const LIB_HOSTS = /^(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com|scdn\.line-apps\.com)$/;

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(Promise.all([
    caches.open(SHELL).then(c => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png', '/favicon.png'])).catch(() => {}),
    caches.open(LIBS).then(c => Promise.all(PRELOAD_LIBS.map(u =>
      c.match(u).then(hit => hit || fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r)))
    ))).catch(() => {}),
  ]));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);

  // ข้อมูลแดชบอร์ด
  if(/\.supabase\.co$/.test(url.hostname) && url.pathname === '/rest/v1/sheet_snapshots'){
    e.respondWith(fetch(req).then(res => {
      if(res.ok){
        const copy = res.clone();
        e.waitUntil(copy.blob().then(b => caches.open(DATA).then(c => c.put(url.href, new Response(b, {
          status: 200, headers: { 'Content-Type': 'application/json', 'X-ACP-Saved': new Date().toISOString() } })))).catch(() => {}));
      }
      return res;
    }).catch(err => caches.open(DATA).then(c => c.match(url.href)).then(hit => {
      if(!hit) throw err;
      return hit.blob().then(b => new Response(b, { status: 200, headers: {
        'Content-Type': 'application/json', 'X-ACP-Offline': hit.headers.get('X-ACP-Saved') || '1' } }));
    })));
    return;
  }

  // ไลบรารี / ฟอนต์ / รูปจากภายนอก: ใช้สำเนาในเครื่องก่อน
  if(LIB_HOSTS.test(url.hostname)){
    e.respondWith(caches.open(LIBS).then(c => c.match(req, { ignoreVary: true }).then(hit => hit || fetch(req).then(res => {
      if(res.ok || res.type === 'opaque') e.waitUntil(c.put(req, res.clone()).catch(() => {}));
      return res;
    }))));
    return;
  }

  if(url.origin !== self.location.origin) return;
  // หน้าหลัก (/, /index, /index.html กับ ?src=… ทุกแบบ) เก็บเป็นสำเนาเดียว
  const page = req.mode === 'navigate';
  if(page && !/^\/(index(\.html)?)?$/.test(url.pathname)) return;
  const key = page ? '/' : req;
  e.respondWith(fetch(req).then(res => {
    if(res.ok && res.type === 'basic'){
      const copy = res.clone();
      e.waitUntil(caches.open(SHELL).then(c => c.put(key, copy)).catch(() => {}));
    }
    return res;
  }).catch(() => caches.open(SHELL).then(c => c.match(key, { ignoreSearch: !page })).then(r => r || Response.error())));
});
