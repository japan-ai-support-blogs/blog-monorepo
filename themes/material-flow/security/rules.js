(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SecurityRules = factory();
}(typeof globalThis === 'object' ? globalThis : this, function() {
  'use strict';
  var DAY = 86400000;

  function published(item, now) {
    return new Date(item.date).getTime() <= now;
  }

  function expired(item, now) {
    return item.kind !== 'guide' &&
      new Date(item.date).getTime() + (item.expires == null ? 90 : item.expires) * DAY < now;
  }

  function within(item, days, now) {
    return published(item, now) && now <= new Date(item.date).getTime() + days * DAY &&
      !expired(item, now);
  }

  function select(items, now) {
    var sorted = items.slice().sort(function(a, b) { return new Date(b.date) - new Date(a.date); });
    return {
      main: sorted.find(function(item) { return item.kind === 'emergency' && within(item, 14, now); }) ||
        sorted.find(function(item) { return item.kind === 'weekly' && within(item, 30, now); }),
      guide: sorted.find(function(item) { return item.kind === 'guide' && within(item, 14, now); })
    };
  }

  return { published: published, expired: expired, within: within, select: select };
}));
