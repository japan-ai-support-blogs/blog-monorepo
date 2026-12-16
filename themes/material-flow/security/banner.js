(function() {
  'use strict';
  var banner = document.getElementById('security-banner');
  if (!banner) return;
  var feed = JSON.parse(document.getElementById('security-feed').textContent);
  document.querySelectorAll('[data-security-language]').forEach(function(link) {
    link.addEventListener('click', function() {
      try {
        localStorage.setItem('ai-security-language', link.getAttribute('data-security-language'));
      } catch (error) {
        console.warn('Security banner: unable to save language preference.', error);
      }
    });
  });
  var language = document.documentElement.lang;
  if (language !== 'ja' && language !== 'en') {
    try {
      language = localStorage.getItem('ai-security-language');
    } catch (error) {
      console.warn('Security banner: unable to read language preference.', error);
    }
  }
  language = language === 'en' ? 'en' : 'ja';
  var text = feed.labels[language];
  var selected = SecurityRules.select(feed.items.filter(function(item) {
    return item.lang === language;
  }), Date.now());
  if (!selected.main) return;
  var key = 'ai-security-dismissed:' + selected.main.translationKey;
  try {
    if (localStorage.getItem(key) === '1') return;
  } catch (error) {
    console.warn('Security banner: unable to read dismissal preference.', error);
  }

  var emergency = selected.main.kind === 'emergency';
  banner.lang = language;
  banner.setAttribute('aria-label', text.title);
  banner.querySelector('nav').setAttribute('aria-label', text.links);
  banner.querySelector('[data-security-close]').setAttribute('aria-label', text.close);
  var index = banner.querySelector('[data-security-index]');
  index.href = feed.indexUrls[language];
  index.textContent = text.list;
  var toggle = banner.querySelector('[data-security-toggle]');
  var otherLanguage = language === 'en' ? 'ja' : 'en';
  toggle.href = feed.indexUrls[otherLanguage];
  toggle.lang = otherLanguage;
  toggle.hreflang = otherLanguage;
  toggle.setAttribute('data-security-language', otherLanguage);
  toggle.textContent = otherLanguage === 'en' ? 'English' : '日本語';
  banner.classList.toggle('security-emergency', emergency);
  banner.querySelector('[data-security-title]').textContent =
    (emergency ? text.urgent : '') + selected.main.title;
  banner.querySelector('[data-security-summary]').textContent = selected.main.summary;
  var read = banner.querySelector('[data-security-read]');
  read.href = selected.main.url;
  read.textContent = emergency ? text.readDetails : text.readLatest;
  if (selected.guide) {
    var guide = banner.querySelector('[data-security-guide]');
    var link = document.createElement('a');
    link.href = selected.guide.url;
    link.textContent = text.newGuide + selected.guide.title + ' (' + text.read + ')';
    guide.appendChild(link);
    guide.hidden = false;
  }
  banner.querySelector('[data-security-close]').addEventListener('click', function() {
    banner.hidden = true;
    updateTocPosition();
    try {
      localStorage.setItem(key, '1');
    } catch (error) {
      console.warn('Security banner: unable to save dismissal preference.', error);
    }
  });
  var toc = document.querySelector('.toc-wrapper');
  var positionPending = false;
  function updateTocPosition() {
    if (!toc) return;
    var top = banner.hidden ? 0 : Math.max(0, banner.getBoundingClientRect().bottom + 20);
    toc.style.setProperty('--security-toc-top', top + 'px');
  }
  function scheduleTocPosition() {
    if (positionPending) return;
    positionPending = true;
    requestAnimationFrame(function() {
      positionPending = false;
      updateTocPosition();
    });
  }
  banner.hidden = false;
  updateTocPosition();
  if (toc) {
    window.addEventListener('scroll', scheduleTocPosition, { passive: true });
    window.addEventListener('resize', scheduleTocPosition);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(scheduleTocPosition).observe(banner);
    }
  }
}());
