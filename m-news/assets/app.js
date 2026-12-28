// M News — small progressive-enhancement script. Pages work without it.
(function () {
  'use strict';

  // Theme toggle (initial theme is set inline in <head> to avoid a flash).
  var themeBtn = document.querySelector('[data-theme-toggle]');
  function syncThemeBtn() {
    if (!themeBtn) return;
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeBtn.textContent = dark ? 'Light' : 'Dark';
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }
  if (themeBtn) {
    syncThemeBtn();
    themeBtn.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      var next = dark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('mnews-theme', next); } catch (e) { /* private mode */ }
      syncThemeBtn();
    });
  }

  // Copy-link buttons.
  document.querySelectorAll('[data-copy-link]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var url = btn.getAttribute('data-copy-link') || window.location.href;
      var done = function () {
        var old = btn.textContent;
        btn.textContent = 'Link copied';
        setTimeout(function () { btn.textContent = old; }, 2000);
      };
      if (navigator.share) {
        navigator.share({ title: document.title, url: url }).catch(function () { /* dismissed */ });
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(function () { window.prompt('Copy this link:', url); });
      } else {
        window.prompt('Copy this link:', url);
      }
    });
  });

  // Archive section filter chips.
  var chips = document.querySelectorAll('[data-archive-filter]');
  if (chips.length) {
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var filter = chip.getAttribute('data-archive-filter');
        chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
        document.querySelectorAll('[data-archive-row]').forEach(function (row) {
          row.style.display =
            filter === 'all' || row.getAttribute('data-archive-row') === filter ? '' : 'none';
        });
        document.querySelectorAll('[data-archive-group]').forEach(function (group) {
          var anyVisible = Array.prototype.some.call(
            group.querySelectorAll('[data-archive-row]'),
            function (row) { return row.style.display !== 'none'; }
          );
          group.style.display = anyVisible ? '' : 'none';
        });
      });
    });
  }

  // Search page.
  var form = document.querySelector('[data-search-form]');
  if (form) {
    var input = form.querySelector('input[type="search"]');
    var status = document.querySelector('[data-search-status]');
    var results = document.querySelector('[data-search-results]');
    var index = null;

    function esc(s) {
      return s.replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function highlight(text, terms) {
      var out = esc(text);
      terms.forEach(function (term) {
        var re = new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
        out = out.replace(re, '<mark>$1</mark>');
      });
      return out;
    }
    function snippet(text, terms) {
      var lower = text.toLowerCase();
      var at = -1;
      terms.forEach(function (t) {
        var i = lower.indexOf(t);
        if (i !== -1 && (at === -1 || i < at)) at = i;
      });
      if (at === -1) return text.slice(0, 220);
      var start = Math.max(0, at - 90);
      var end = Math.min(text.length, at + 160);
      return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
    }
    function run(query) {
      var terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) {
        status.textContent = 'Type a word or phrase to search every edition.';
        results.innerHTML = '';
        return;
      }
      if (!index) { status.textContent = 'Loading the archive index…'; return; }
      var hits = [];
      index.forEach(function (entry) {
        var hay = (entry.headline + ' ' + entry.topic + ' ' + entry.text).toLowerCase();
        var score = 0;
        var all = terms.every(function (t) {
          var inHeadline = entry.headline.toLowerCase().includes(t);
          if (inHeadline) score += 3;
          if (hay.includes(t)) { score += 1; return true; }
          return false;
        });
        if (all) hits.push({ entry: entry, score: score });
      });
      hits.sort(function (a, b) {
        return b.score - a.score || b.entry.date.localeCompare(a.entry.date);
      });
      status.textContent = hits.length
        ? hits.length + (hits.length === 1 ? ' result' : ' results') + ' for “' + query + '”'
        : 'No results for “' + query + '”. Try fewer or different words.';
      results.innerHTML = hits.slice(0, 60).map(function (hit) {
        var e = hit.entry;
        return '<article class="result sec-' + e.section + '">' +
          '<div class="kicker">' + esc(e.sectionLabel) + ' · ' + esc(e.dateLabel) + '</div>' +
          '<h3><a href="' + e.url + '">' + highlight(e.headline, terms) + '</a></h3>' +
          '<p>' + highlight(snippet(e.text, terms), terms) + '</p></article>';
      }).join('');
    }

    fetch('/search-index.json')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        index = data;
        var q = new URLSearchParams(window.location.search).get('q') || '';
        if (q) { input.value = q; run(q); }
        else status.textContent = 'Search ' + data.length + ' stories across every edition.';
      })
      .catch(function () { status.textContent = 'Search index could not be loaded. Browse the archive instead.'; });

    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { run(input.value.trim()); }, 180);
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      run(input.value.trim());
      var url = new URL(window.location.href);
      url.searchParams.set('q', input.value.trim());
      window.history.replaceState(null, '', url);
    });
  }
})();
