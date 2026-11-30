// Im Test: IGDB-Bildadressen durch lokal erzeugte Bilder ersetzen
new MutationObserver((muts) => {
  for (const m of muts) for (const n of m.addedNodes) {
    if (!(n instanceof Element)) continue;
    for (const im of n.matches('img') ? [n] : n.querySelectorAll('img')) {
      const u = im.getAttribute('src');
      if (u && window.__rewriteImg && window.__rewriteImg[u]) im.src = window.__rewriteImg[u];
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true });
