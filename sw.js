// Service worker ของเว็บแอป (ติดตั้งลงคอม/มือถือได้)
// - หน้าเว็บและไฟล์ในเว็บเดียวกัน: ดึงจากเน็ตก่อนเสมอ (ได้ฉบับล่าสุด) ถ้าออฟไลน์จึงใช้สำเนาที่เก็บไว้
// - ข้อมูลจาก Supabase / ไลบรารีจาก cdnjs / ฟอนต์: ไม่ยุ่ง ให้เบราว์เซอร์จัดการตามปกติ (ข้อมูลต้องสดเสมอ)
const CACHE = 'acp-shell-v1';
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.add('/')).catch(() => {}));   // เก็บหน้าหลักไว้ตั้งแต่ติดตั้ง
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin !== self.location.origin) return;
  // หน้าหลัก (/, /index, /index.html กับ ?src=… ทุกแบบ) เก็บเป็นสำเนาเดียว
  const page = req.mode === 'navigate';
  if(page && !/^\/(index(\.html)?)?$/.test(url.pathname)) return;
  const key = page ? '/' : req;
  e.respondWith(fetch(req).then(res => {
    if(res.ok && res.type === 'basic'){
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {});
    }
    return res;
  }).catch(() => caches.match(key).then(r => r || Response.error())));
});
