'use strict';

const indexUrls = {
  ja: 'https://jpaiblog.github.io/blog/security/',
  en: 'https://jpaiblog.github.io/blog/en/security/'
};

const feedUrls = Object.fromEntries(
  Object.entries(indexUrls).map(([lang, url]) => [lang, `${url}atom.xml`])
);

const labels = {
  ja: {
    title: 'Azure AI セキュリティ情報',
    subscribe: 'セキュリティ情報を RSS で購読',
    intro: 'Azure OpenAI・Microsoft Foundry・Azure AI Search・Azure Machine Learning をお使いの方向けのセキュリティ情報です。',
    emergency: '臨時のお知らせ', latest: '最新号', guides: '実践ガイド（常設）',
    backnumbers: 'バックナンバー（過去 3 か月）', read: '読む →', readLatest: '最新号を読む →',
    readDetails: '詳細を読む →', list: '一覧', close: '閉じる', urgent: '緊急：',
    newGuide: '新着ガイド：', languages: '表示言語', links: 'セキュリティ情報のリンク',
    empty: '現在掲載中の定期号はありません。', reviewed: '最終確認日：',
    reviewCycle: '（6 か月ごとに見直し）', published: '公開日：', period: '対象期間：',
    asOf: 'この号の内容は公開日時点の情報です。',
    expired: 'この号は掲載期間を過ぎています。',
    expiredDetail: '内容が古くなっている可能性があります。最新の情報は一覧をご覧ください。',
    retention: '掲載から 3 か月（90 日）を過ぎた号は一覧から外しています。最新の情報はこちらをご確認ください：',
    msrc: 'MSRC のセキュリティ更新プログラム ガイド',
    backLink: 'バックナンバー一覧へ', guideLink: '実践ガイド一覧へ'
  },
  en: {
    title: 'Azure AI Security Updates',
    subscribe: 'Subscribe to security updates via RSS',
    intro: 'Security information for users of Azure OpenAI, Microsoft Foundry, Azure AI Search, and Azure Machine Learning.',
    emergency: 'Urgent notices', latest: 'Latest issue', guides: 'Practical guides (permanent)',
    backnumbers: 'Previous issues (past 3 months)', read: 'Read →', readLatest: 'Read latest issue →',
    readDetails: 'Read details →', list: 'All updates', close: 'Close', urgent: 'Urgent: ',
    newGuide: 'New guide: ', languages: 'Language', links: 'Security update links',
    empty: 'There are no current regular issues.', reviewed: 'Last reviewed: ',
    reviewCycle: '(review every 6 months)', published: 'Published: ', period: 'Coverage: ',
    asOf: 'This issue reflects information available at the time of publication.',
    expired: 'This issue is no longer current.',
    expiredDetail: 'Its contents may be out of date. Visit the updates page for current information.',
    retention: 'Issues older than 3 months (90 days) are removed from this list. For the latest information, see:',
    msrc: 'MSRC Security Update Guide',
    backLink: 'Previous issues', guideLink: 'Practical guides'
  }
};

function language(post) {
  return post && post.lang === 'en' ? 'en' : 'ja';
}

module.exports = { indexUrls, feedUrls, labels, language };
