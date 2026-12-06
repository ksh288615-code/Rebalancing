function formatAccountBadgeText(item) {
  if (!item) return '일반계좌';
  var acctCat = getHoldingAccountCategory(item);
  var rawAcct = String(item.account || '').trim();
  if (!rawAcct || rawAcct === acctCat) return acctCat;

  var parts = rawAcct
    .split(/[·/|+]+/)
    .map(function(s) { return s.trim(); })
    .filter(Boolean);

  var cleaned = [];
  parts.forEach(function(part) {
    var norm = resolveAccountCategory(part);
    if (norm === acctCat && part !== acctCat && parts.indexOf(acctCat) !== -1) return;
    if (cleaned.indexOf(part) === -1) cleaned.push(part);
  });

  if (cleaned.indexOf(acctCat) === -1) cleaned.push(acctCat);
  return cleaned.join(' · ');
}

function buildEffectiveAccountLabel(accountType, customAccount) {
  var typeClean = resolveAccountCategory(accountType || '일반계좌');
  var customClean = String(customAccount || '').trim();
  if (!customClean) return typeClean;

  var parts = customClean
    .split(/[·/|+]+/)
    .map(function(s) { return s.trim(); })
    .filter(Boolean);

  var cleaned = [];
  parts.forEach(function(part) {
    var norm = resolveAccountCategory(part);
    if (norm === typeClean && part !== typeClean && parts.indexOf(typeClean) !== -1) return;
    if (cleaned.indexOf(part) === -1) cleaned.push(part);
  });

  if (cleaned.indexOf(typeClean) === -1) cleaned.push(typeClean);
  return cleaned.join(' · ');
}
