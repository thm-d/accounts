/* Mes comptes — fonctionnement sans connexion
   Règle : le réseau d'abord (toujours la dernière version publiée),
   la copie gardée dans le téléphone en secours (pas de réseau, ou pas de réponse en 3 secondes).
   VERSION : à changer seulement pour forcer le téléphone à jeter sa copie et en refaire une neuve. */
const VERSION = 'v1';
const CACHE = 'mescomptes-' + VERSION;
const ATTENTE = 3000; // millisecondes avant de basculer sur la copie
const FICHIERS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.allSettled(FICHIERS.map(f => c.add(new Request(f, { cache: 'no-cache' })))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('mescomptes-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// la page : réseau d'abord, copie en secours
function page(e) {
  const req = e.request;
  const reseau = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(rep => {
    if (rep && rep.ok) {
      const copie = rep.clone();
      caches.open(CACHE).then(c => { c.put('./index.html', copie.clone()); c.put('./', copie); });
    }
    return rep;
  });
  const secours = () => caches.match('./index.html').then(r => r || caches.match('./'));
  return new Promise(resolve => {
    let fini = false;
    const minuteur = setTimeout(() => secours().then(r => { if (r && !fini) { fini = true; resolve(r); } }), ATTENTE);
    reseau.then(r => { if (!fini) { fini = true; clearTimeout(minuteur); resolve(r); } })
      .catch(() => secours().then(r => { if (!fini) { fini = true; clearTimeout(minuteur); resolve(r || Response.error()); } }));
    e.waitUntil(reseau.catch(() => {}));   // la mise à jour de la copie continue même si la copie a déjà été affichée
  });
}

// icônes, manifeste, police : la copie d'abord, sinon le réseau (et on la garde)
function fichier(e) {
  return caches.match(e.request).then(r => r || fetch(e.request).then(rep => {
    if (rep && (rep.ok || rep.type === 'opaque')) { const copie = rep.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); }
    return rep;
  }));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' || (url.origin === location.origin && /\/(index\.html)?$/.test(url.pathname))) return e.respondWith(page(e));
  if (url.origin === location.origin || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return e.respondWith(fichier(e));
});
