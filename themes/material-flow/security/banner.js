(function() {
  'use strict';
  var banner = document.getElementById('security-banner');
  if (!banner) return;
  var feed = JSON.parse(document.getElementById('security-feed').textContent);
  var selected = SecurityRules.select(feed.items, Date.now());
  if (!selected.main) return;
  var key = 'ai-security-dismissed:' + selected.main.id;
  try {
    if (localStorage.getItem(key) === '1') return;
  } catch (error) {
    console.warn('Security banner: unable to read dismissal preference.', error);
  }

  var emergency = selected.main.kind === 'emergency';
  banner.classList.toggle('security-emergency', emergency);
  banner.querySelector('[data-security-title]').textContent =
    (emergency ? '緊急：' : '') + selected.main.title;
  banner.querySelector('[data-security-summary]').textContent = selected.main.summary;
  var read = banner.querySelector('[data-security-read]');
  read.href = selected.main.url;
  read.textContent = emergency ? '詳細を読む →' : '最新号を読む →';
  if (selected.guide) {
    var guide = banner.querySelector('[data-security-guide]');
    var link = document.createElement('a');
    link.href = selected.guide.url;
    link.textContent = '新着ガイド：' + selected.guide.title + '（読む →）';
    guide.appendChild(link);
    guide.hidden = false;
  }
  banner.querySelector('[data-security-close]').addEventListener('click', function() {
    banner.hidden = true;
    try {
      localStorage.setItem(key, '1');
    } catch (error) {
      console.warn('Security banner: unable to save dismissal preference.', error);
    }
  });
  banner.hidden = false;
}());
