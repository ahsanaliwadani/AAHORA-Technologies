import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import {
  computeHmacWebhookSignature,
  generateOtpCode,
  hashOtpCode,
  hashPassword,
  isPrivateOrReservedIp,
  isValidDomain,
  normalizePaymentId,
  validateSafeExternalUrl,
  verifyHmacWebhookSignature,
  verifyOtpHash,
  verifyPassword,
} from '../server/security.ts';
import { TOOL_REGISTRY } from '../src/data/toolRegistry.ts';
import {
  binaryToText,
  crc32Hex,
  decodeBase64,
  decodeJwt,
  encodeBase64,
  escapeHtmlEntities,
  explainCron,
  formatCss,
  formatSql,
  hexToRgb,
  hexToText,
  inspectIpAddress,
  jsonToXml,
  jsonToYamlString,
  minifySql,
  rgbToHex,
  rgbToHsl,
  textToBinary,
  textToHex,
  textToUnicode,
  unescapeHtmlEntities,
  unicodeToText,
  yamlToJsonString,
} from '../src/lib/devUtils.ts';
import {
  createSampleStudioPdf,
  deletePdfPages,
  extractPdfPages,
  mergePdfs,
  parsePageRange,
  rotatePdf,
} from '../src/lib/pdfOperations.ts';
import {
  buildToolSeoContent,
  generateRobotsTxt,
  generateSitemapXml,
} from '../src/lib/seo.ts';
import { searchTools } from '../src/lib/toolSearch.ts';

test('Tool registry IDs and routes are unique and complete', () => {
  const seenIds = new Set<string>();
  assert.ok(TOOL_REGISTRY.length >= 80, 'Expected at least 80 real working tools');
  for (const t of TOOL_REGISTRY) {
    assert.ok(!seenIds.has(t.id), `Duplicate tool ID: ${t.id}`);
    seenIds.add(t.id);
    assert.ok(t.name.length > 2);
    assert.ok(t.description.length > 10);
    assert.ok(t.route.startsWith('/'));
  }
});

test('Password hashing uses unique salts and verifies accurately', () => {
  const h1 = hashPassword('StrongP@ssword123!');
  const h2 = hashPassword('StrongP@ssword123!');
  assert.notEqual(h1, h2, 'Salts must be random per hash');
  assert.equal(verifyPassword('StrongP@ssword123!', h1), true);
  assert.equal(verifyPassword('WrongPassword', h1), false);
});

test('SSRF protection blocks private, loopback, metadata IPs, and non-http schemes', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);

  assert.equal((await validateSafeExternalUrl('file:///etc/passwd', true)).ok, false);
  assert.equal((await validateSafeExternalUrl('http://127.0.0.1:3000/api/health', true)).ok, false);
  assert.equal((await validateSafeExternalUrl('http://localhost/admin', true)).ok, false);
  assert.equal((await validateSafeExternalUrl('http://169.254.169.254/latest/meta-data', true)).ok, false);
  assert.equal((await validateSafeExternalUrl('https://93.184.216.34/', true)).ok, true);

  assert.equal(isValidDomain('example.com'), true);
  assert.equal(isValidDomain('localhost'), false);
  assert.equal(isValidDomain('sub.localhost'), false);
  assert.equal(isValidDomain('metadata.google.internal'), false);
  assert.equal(isValidDomain('service.internal'), false);
  assert.equal(isValidDomain('bad domain; rm -rf /'), false);
});

test('Developer encoding, JWT, XML, YAML, SQL, CSS, and Color transforms work accurately', () => {
  const sample = 'AAHORA 🚀 2026';
  assert.equal(decodeBase64(encodeBase64(sample)), sample);
  assert.equal(unescapeHtmlEntities(escapeHtmlEntities('<a x="1">5 & 3</a>')), '<a x="1">5 & 3</a>');
  assert.equal(unicodeToText(textToUnicode('ABC')), 'ABC');
  assert.equal(binaryToText(textToBinary('Hi!')), 'Hi!');
  assert.equal(hexToText(textToHex('AAHORA')), 'AAHORA');

  const jwt =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI0MiIsInJvbGUiOiJwcm8ifQ.sig';
  const decoded = decodeJwt(jwt);
  assert.equal(decoded.header.alg, 'HS256');
  assert.equal(decoded.payload.sub, '42');

  const xml = jsonToXml({ app: 'AAHORA', ok: true }, 'root');
  assert.ok(xml.includes('<app>AAHORA</app>'));

  const yml = jsonToYamlString('{"a":1,"b":"two"}');
  const back = JSON.parse(yamlToJsonString(yml));
  assert.equal(back.a, 1);
  assert.equal(back.b, 'two');

  const sql = formatSql('select id, email from users where id = 1;');
  assert.ok(sql.includes('SELECT'));
  assert.equal(minifySql('SELECT  *\n-- comment\nFROM users;'), 'SELECT * FROM users;');

  assert.equal(formatCss('a { color: red; }', true), 'a{color:red}');
  assert.equal(crc32Hex(new TextEncoder().encode('123456789')), 'cbf43926');

  const rgb = hexToRgb('#7654F6');
  assert.deepEqual(rgb, { r: 118, g: 84, b: 246 });
  assert.equal(rgbToHex(118, 84, 246), '#7654F6');
  assert.equal(rgbToHsl(118, 84, 246).h, 253);

  assert.equal(explainCron('0 2 * * 1-5').valid, true);
  assert.equal(explainCron('invalid').valid, false);
  assert.equal(inspectIpAddress('192.168.0.1').version, 'IPv4');
  assert.equal(inspectIpAddress('::1').version, 'IPv6');
});

test('Real PDF operations: create sample, merge, extract, delete, and rotate', async () => {
  const sampleBytes = await createSampleStudioPdf();
  const sampleDoc = await PDFDocument.load(sampleBytes);
  assert.equal(sampleDoc.getPageCount(), 2);

  // Merge two copies -> 4 pages
  const mergedBytes = await mergePdfs([sampleBytes.buffer as ArrayBuffer, sampleBytes.buffer as ArrayBuffer]);
  const mergedDoc = await PDFDocument.load(mergedBytes);
  assert.equal(mergedDoc.getPageCount(), 4);

  // Extract pages 1,3-4 -> 3 pages
  const idxs = parsePageRange('1,3-4', 4);
  assert.deepEqual(idxs, [0, 2, 3]);
  const extracted = await extractPdfPages(mergedBytes.buffer as ArrayBuffer, idxs);
  assert.equal((await PDFDocument.load(extracted)).getPageCount(), 3);

  // Delete page 2 -> 2 pages
  const deleted = await deletePdfPages(extracted.buffer as ArrayBuffer, [1]);
  assert.equal((await PDFDocument.load(deleted)).getPageCount(), 2);

  // Rotate +90°
  const rotated = await rotatePdf(deleted.buffer as ArrayBuffer, 90);
  const rotatedDoc = await PDFDocument.load(rotated);
  assert.equal(rotatedDoc.getPage(0).getRotation().angle, 90);
});

test('SEO metadata, sitemap.xml, and robots.txt are unique, complete, and AAHORA-branded', () => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const tool of TOOL_REGISTRY) {
    assert.ok(tool.seoTitle.includes('AAHORA'), `Missing AAHORA in seoTitle for ${tool.id}`);
    assert.ok(!/toolnova/i.test(tool.seoTitle), `Old brand in seoTitle for ${tool.id}`);
    assert.ok(!/toolnova/i.test(tool.description), `Old brand in description for ${tool.id}`);
    assert.ok(!titles.has(tool.seoTitle), `Duplicate seoTitle: ${tool.seoTitle}`);
    assert.ok(!descriptions.has(tool.description), `Duplicate description: ${tool.description}`);
    titles.add(tool.seoTitle);
    descriptions.add(tool.description);

    const content = buildToolSeoContent(tool);
    assert.ok(content.faqs.length >= 2, `Missing FAQs for ${tool.id}`);
    assert.ok(content.related.length >= 1, `Missing related tools for ${tool.id}`);
  }

  const sitemap = generateSitemapXml('https://aahora.app/');
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(sitemap.includes('<loc>https://aahora.app/</loc>'));
  assert.ok(sitemap.includes('<loc>https://aahora.app/pdf-studio</loc>'));
  assert.ok(sitemap.includes('<loc>https://aahora.app/tool/merge-pdf</loc>'));
  assert.ok(!sitemap.includes('/admin'), 'Admin route must not appear in sitemap');
  assert.ok(!sitemap.includes('/dashboard'), 'Dashboard route must not appear in sitemap');

  const robots = generateRobotsTxt('https://aahora.app');
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Sitemap: https://aahora.app/sitemap.xml'));
});

test('Fuzzy smart search handles typos, synonyms, out-of-order words, and abbreviations', () => {
  // Typos
  assert.equal(searchTools('merg pdf')[0]?.tool.id, 'merge-pdf');
  assert.ok(searchTools('jsoon formater').slice(0, 3).some((r) => r.tool.id === 'json-formatter'));
  assert.ok(searchTools('pdf editer').slice(0, 3).some((r) => r.tool.id === 'pdf-studio'));
  assert.ok(searchTools('comprss pdf').slice(0, 3).some((r) => r.tool.id === 'compress-pdf'));
  assert.ok(searchTools('passwrd').slice(0, 3).some((r) => r.tool.id === 'password-generator'));

  // Synonyms / intent without exact name
  assert.ok(searchTools('combine pdf').slice(0, 3).some((r) => r.tool.id === 'merge-pdf'));
  assert.ok(searchTools('shrink photo').slice(0, 4).some((r) => r.tool.id === 'image-compressor'));
  assert.ok(searchTools('beautify json').slice(0, 3).some((r) => r.tool.id === 'json-formatter'));
  assert.ok(searchTools('cut pages pdf').slice(0, 4).some((r) => r.tool.id === 'split-pdf'));

  // Out-of-order words & abbreviation
  assert.ok(searchTools('turn pdf').slice(0, 4).some((r) => r.tool.id === 'rotate-pdf'));
  assert.ok(searchTools('jfmt').slice(0, 5).some((r) => r.tool.id === 'json-formatter'));

  // Respects disabled IDs
  const filtered = searchTools('merge pdf', { disabledIds: new Set(['merge-pdf']) });
  assert.ok(!filtered.some((r) => r.tool.id === 'merge-pdf'));
});

test('Email OTP hashing and Google Apps Script HMAC webhook signature verification work securely', async () => {
  const secret = 'test-webhook-secret-value-123456';
  const otp = generateOtpCode();
  assert.match(otp, /^\d{6}$/);

  const challengeId = 'challenge-abc-123';
  const otpHash = hashOtpCode(challengeId, otp, secret);
  assert.equal(verifyOtpHash(challengeId, otp, secret, otpHash), true);
  assert.equal(verifyOtpHash(challengeId, '000000', secret, otpHash), false);
  assert.equal(verifyOtpHash('other-challenge', otp, secret, otpHash), false);

  const nowTs = String(Math.floor(Date.now() / 1000));
  const payload = JSON.stringify({ event: 'gmail_payment', extractedAmountPkr: 1387, extractedTid: 'NP-984210' });
  const sig = computeHmacWebhookSignature(nowTs, payload, secret);
  assert.equal(verifyHmacWebhookSignature(nowTs, payload, sig, secret), true);
  assert.equal(verifyHmacWebhookSignature(nowTs, payload + ' ', sig, secret), false);
  assert.equal(verifyHmacWebhookSignature(String(Number(nowTs) - 3600), payload, sig, secret), false);

  // Verify ASCII-escaped Unicode email JSON (matches Apps Script toAsciiJson_) verifies cleanly
  const unicodePayload = JSON.stringify({
    subject: 'NayaPay • Payment Received — ₨ 1,387',
    snippet: 'You received PKR 1,387.00\u00a0from Ali’s account ✅ ادائیگی موصول ہوئی',
  }).replace(/[\u007f-\uffff]/g, (ch) => '\\u' + ('0000' + ch.charCodeAt(0).toString(16)).slice(-4));
  assert.equal(/^[\x00-\x7f]*$/.test(unicodePayload), true);
  const unicodeSig = computeHmacWebhookSignature(nowTs, unicodePayload, secret);
  assert.equal(verifyHmacWebhookSignature(nowTs, unicodePayload, unicodeSig, secret), true);

  const { generateAppsScriptCode } = await import('../src/lib/appsScriptTemplate.ts');
  const script = generateAppsScriptCode('https://aahora.ahsanali.bond');
  assert.ok(script.includes('toAsciiJson_'));
  assert.ok(script.includes('Utilities.Charset.UTF_8'));
  assert.ok(script.includes('application/json; charset=utf-8'));

  assert.equal(normalizePaymentId('NP-9842 10'), 'NP984210');
});

test('Control Center RBAC resolves role presets, explicit overrides, and non-admin denials accurately', async () => {
  const { ADMIN_ROLE_DEFINITIONS, ALL_ADMIN_PERMISSIONS, hasAdminPermission, resolveEffectivePermissions } =
    await import('../src/lib/rbac.ts');

  assert.equal(Object.keys(ADMIN_ROLE_DEFINITIONS).length, 7);
  assert.equal(resolveEffectivePermissions('user', 'super_owner').length, 0);
  assert.equal(hasAdminPermission({ role: 'user', adminRole: 'super_owner' }, 'analytics.read'), false);

  // super_owner always receives full permissions
  assert.deepEqual(resolveEffectivePermissions('admin', 'super_owner'), ALL_ADMIN_PERMISSIONS);
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'super_owner' }, 'backup.manage'), true);

  // finance_manager can manage billing/coupons but not delete users or restore backups
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'finance_manager' }, 'billing.manage'), true);
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'finance_manager' }, 'coupons.manage'), true);
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'finance_manager' }, 'users.delete'), false);
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'finance_manager' }, 'backup.manage'), false);

  // readonly_analyst can only inspect analytics
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'readonly_analyst' }, 'analytics.read'), true);
  assert.equal(hasAdminPermission({ role: 'admin', adminRole: 'readonly_analyst' }, 'tools.manage'), false);

  // explicit permission override replaces default preset for non-super_owner roles
  const customAdmin = {
    role: 'admin' as const,
    adminRole: 'readonly_analyst' as const,
    permissions: ['analytics.read' as const, 'seo.manage' as const],
  };
  assert.equal(hasAdminPermission(customAdmin, 'seo.manage'), true);
  assert.equal(hasAdminPermission(customAdmin, 'billing.manage'), false);

  // live robots.txt and sitemap.xml respect SeoSettings overrides
  const customRobots = generateRobotsTxt('https://aahora.ahsanali.bond', {
    globalTitleSuffix: ' — AAHORA',
    defaultOgImage: '/og.png',
    homeTitle: 'AAHORA',
    homeDescription: 'Platform',
    robotsExtraRules: 'Disallow: /internal-sandbox/',
    customPages: [],
    redirects: [],
  });
  assert.ok(customRobots.includes('Disallow: /internal-sandbox/'));

  const customSitemap = generateSitemapXml('https://aahora.ahsanali.bond', {
    globalTitleSuffix: ' — AAHORA',
    defaultOgImage: '/og.png',
    homeTitle: 'AAHORA',
    homeDescription: 'Platform',
    robotsExtraRules: '',
    customPages: [{ path: '/custom-landing', title: 'Custom', description: 'Desc' }],
    redirects: [],
  });
  assert.ok(customSitemap.includes('<loc>https://aahora.ahsanali.bond/custom-landing</loc>'));
});

test('SBP Raast dynamic QR builder emits interoperable P2P payload with valid CRC-16/CCITT-FALSE', async () => {
  const {
    buildDynamicRaastQrPayload,
    buildStandardRaastDynamicQrPayload,
    formatRaastAmount,
    isValidPakistaniIban,
    NAYAPAY_BENEFICIARY_IBAN,
    NAYAPAY_STATIC_RAAST_QR,
    parseRaastTlv,
    verifyRaastQrChecksum,
  } = await import('../src/lib/emvQr.ts');

  assert.equal(verifyRaastQrChecksum(NAYAPAY_STATIC_RAAST_QR), true);
  assert.equal(verifyRaastQrChecksum(NAYAPAY_STATIC_RAAST_QR.slice(0, -1) + '0'), false);
  assert.equal(isValidPakistaniIban(NAYAPAY_BENEFICIARY_IBAN), true);
  assert.equal(isValidPakistaniIban('PK00NAYA1234503346920422'), false);
  assert.equal(formatRaastAmount(1387), '1387');
  assert.equal(formatRaastAmount(1387.5), '1387.50');
  assert.equal(formatRaastAmount(0), null);

  const dynamic = buildDynamicRaastQrPayload(NAYAPAY_STATIC_RAAST_QR, 1387);
  assert.ok(dynamic, 'Expected valid dynamic Raast QR payload');
  assert.equal(verifyRaastQrChecksum(dynamic), true);

  const tags = parseRaastTlv(dynamic);
  assert.ok(tags);
  const map = new Map(tags.map((t) => [t.tag, t.value]));
  assert.equal(map.get('00'), '02');
  assert.equal(map.get('01'), '12');
  assert.equal(map.get('02'), '30');
  assert.equal(map.get('04'), NAYAPAY_BENEFICIARY_IBAN);
  assert.equal(map.get('05'), '1387');
  assert.equal(map.has('11'), false);
  assert.equal(tags[tags.length - 1]?.tag, '10');

  const withMeta = buildStandardRaastDynamicQrPayload({
    iban: NAYAPAY_BENEFICIARY_IBAN,
    amountPkr: 1387.5,
    fiName: 'NayaPay',
    particulars: 'AAH-123456',
  });
  assert.ok(withMeta && verifyRaastQrChecksum(withMeta));
  const metaMap = new Map(parseRaastTlv(withMeta)!.map((t) => [t.tag, t.value]));
  assert.equal(metaMap.get('03'), 'NayaPay');
  assert.equal(metaMap.get('05'), '1387.50');
  assert.equal(metaMap.get('06'), 'AAH123456');

  assert.equal(buildDynamicRaastQrPayload(NAYAPAY_STATIC_RAAST_QR, 0), null);
  assert.equal(buildDynamicRaastQrPayload('INVALID', 500), null);
  assert.equal(buildStandardRaastDynamicQrPayload({ iban: 'INVALID', amountPkr: 500 }), null);
});

test('Last-11-digit TID matching handles prefixes, spacing, and receiver number exclusion', async () => {
  const { extractAmountPkrFromText, extractDigitRunsLast11, extractDigitsLast11, tidMatchesByLast11 } =
    await import('../src/lib/paymentHelpers.ts');

  assert.equal(extractAmountPkrFromText('You received PKR 1,387.00'), 1387);
  assert.equal(extractAmountPkrFromText('Transfer of Rs.2,450.50 completed'), 2450.5);
  assert.equal(extractAmountPkrFromText('Credited 5000/- to account'), 5000);
  assert.equal(extractAmountPkrFromText('1,387 PKR received via Raast'), 1387);
  assert.equal(extractAmountPkrFromText('No money mentioned here'), null);

  assert.equal(extractDigitsLast11('NP-2026122812345678901'), '12345678901');
  assert.equal(extractDigitsLast11('2026 1228 1234 5678 901'), '12345678901');
  assert.equal(extractDigitsLast11('ABC-12345'), '');

  assert.equal(tidMatchesByLast11('NP-2026122812345678901', '9912345678901'), true);
  assert.equal(tidMatchesByLast11('2026122812345678901', '2026122812345678902'), false);
  assert.equal(tidMatchesByLast11('SHORT-1234', 'SHORT-1234'), false);

  const sampleEmail =
    'You received PKR 1,387.00 to account 03346920422 (PK09NAYA1234503346920422). Transaction ID: RAAST 20261228 98765432109 completed.';
  const runs = extractDigitRunsLast11(sampleEmail, ['03346920422', 'PK09NAYA1234503346920422']);
  assert.ok(runs.includes('98765432109'), `Expected transaction tail in ${JSON.stringify(runs)}`);
  assert.ok(!runs.includes('03346920422'), 'Receiver phone must be excluded');
});

test('Generated Apps Script parses real NayaPay Cha-Ching email accurately', async () => {
  const vm = await import('node:vm');
  const { generateAppsScriptCode } = await import('../src/lib/appsScriptTemplate.ts');
  const script = generateAppsScriptCode('https://aahora.ahsanali.bond', '03346920422');
  assert.ok(script.includes('from:service@nayapay.com'));
  assert.ok(script.includes('"Cha-Ching"'));

  const ctx = vm.createContext({});
  vm.runInContext(
    script.replace(/const ACCOUNT_WATCH_NUMBER =/, 'var ACCOUNT_WATCH_NUMBER ='),
    ctx
  );

  const realEmailBody = [
    'NayaPay',
    'Cha-Ching!',
    'Ahsan Ali',
    'easypaisa Bank-4854',
    '28 Dec 2026, 03:10 PM',
    'Rs. 1,387',
    'AMOUNT DETAILS',
    'Service Fee (Incl. Tax)',
    'Rs. 0',
    'Amount Received',
    'Rs. 1,387',
    'Total Amount',
    'Rs. 1,387',
    'TRANSACTION DETAILS',
    'Transaction ID',
    'TMICFBPK2812270607926',
    '80374',
    'ADDITIONAL INFORMATION',
    'Source Acc. Title',
    'Ahsan Ali',
    'Source Bank',
    'easypaisa Bank',
    'Raast ID / IBAN',
    '••••4854',
    'Destination Acc. Title',
    'Ahsan Ali',
    'Channel',
    'Raast',
  ].join('\n');

  const extracted = vm.runInContext(
    `extractPaymentFields_(${JSON.stringify('Cha-Ching! You received Rs. 1,387')}, ${JSON.stringify(realEmailBody)})`,
    ctx
  ) as { amountPkr: number | null; tid: string; tidLast11: string; refCode: string; senderName: string };

  assert.equal(extracted.amountPkr, 1387);
  assert.equal(extracted.tid, 'TMICFBPK281227060792680374');
  assert.equal(extracted.tidLast11, '60792680374');
  assert.equal(extracted.senderName, 'Ahsan Ali (easypaisa Bank - Raast)');
});

test('AI Background Remover registry & matte refinement operations work accurately', async () => {
  const bgTool = TOOL_REGISTRY.find((t) => t.id === 'ai-background-remover');
  assert.ok(bgTool, 'ai-background-remover should exist in TOOL_REGISTRY');
  assert.equal(bgTool.category, 'image');

  const { buildRefinedAlpha, DEFAULT_ADJUSTMENTS } = await import('../src/lib/bgRemoverEngine.ts');
  const w = 11;
  const h = 11;
  const base = new Uint8ClampedArray(w * h);
  // Centered 5x5 solid square (x,y in 3..7)
  for (let y = 3; y <= 7; y++) {
    for (let x = 3; x <= 7; x++) {
      base[y * w + x] = 255;
    }
  }

  // Eroding by 1px must shrink the 5x5 square to 3x3 (edge x=3 becomes 0, center x=5 stays 255)
  const eroded = buildRefinedAlpha(base, w, h, {
    ...DEFAULT_ADJUSTMENTS,
    edgeShift: -1,
    edgeSmooth: 0,
    feather: 0,
    edgeCleanup: 0,
  });
  assert.equal(eroded[3 * w + 3], 0);
  assert.equal(eroded[5 * w + 5], 255);

  // Dilating by 1px must expand the 5x5 square to x=2..8
  const dilated = buildRefinedAlpha(base, w, h, {
    ...DEFAULT_ADJUSTMENTS,
    edgeShift: 1,
    edgeSmooth: 0,
    feather: 0,
    edgeCleanup: 0,
  });
  assert.equal(dilated[2 * w + 2], 255);
  assert.equal(dilated[1 * w + 1], 0);

  // Feathering creates smooth partial alpha values at boundary
  const feathered = buildRefinedAlpha(base, w, h, {
    ...DEFAULT_ADJUSTMENTS,
    edgeShift: 0,
    edgeSmooth: 0,
    feather: 2,
    edgeCleanup: 0,
  });
  assert.ok(feathered[2 * w + 5] > 0 && feathered[2 * w + 5] < 255);

  // Brush delta restores an external pixel and erases a center pixel
  const brushDelta = new Int16Array(w * h);
  brushDelta[0] = 255;
  brushDelta[5 * w + 5] = -255;
  const brushed = buildRefinedAlpha(
    base,
    w,
    h,
    { ...DEFAULT_ADJUSTMENTS, edgeSmooth: 0, feather: 0, edgeCleanup: 0 },
    brushDelta
  );
  assert.equal(brushed[0], 255);
  assert.equal(brushed[5 * w + 5], 0);
});

test('All AAHORA email templates render bordered brand logo, legal links, and escape untrusted input', async () => {
  const {
    buildOtpEmailHtml,
    buildPaymentVerifiedEmailHtml,
    buildSupportReplyEmailHtml,
    buildSystemTestEmailHtml,
  } = await import('../server/emailTemplates.ts');

  const otpHtml = buildOtpEmailHtml('Ali <script>', '482910', 'https://aahora.ahsanali.bond');
  const receiptHtml = buildPaymentVerifiedEmailHtml(
    {
      id: 'ord-1',
      userId: 'u-1',
      userEmail: 'ali@example.com',
      userName: 'Ali',
      plan: 'pro',
      billingCycle: 'monthly',
      referenceCode: 'AAH-991122',
      tid: 'TMICFBPK281227',
      amountPkr: 1387,
      amountUsd: 4.99,
      status: 'verified',
      senderAccount: '03346920422',
      paymentNote: 'AAH-991122',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
    },
    'https://aahora.ahsanali.bond'
  );
  const testHtml = buildSystemTestEmailHtml('Admin', 'AAHORA <aahora@ahsanali.bond>', 'http://localhost:3000');
  const supportHtml = buildSupportReplyEmailHtml({
    recipientName: 'Sara',
    ticketSubject: 'Billing <help>',
    ticketId: 'tick-12345678',
    replyBody: 'Line one\nLine two',
    appUrl: 'https://aahora.ahsanali.bond',
  });

  for (const html of [otpHtml, receiptHtml, testHtml, supportHtml]) {
    assert.ok(html.includes('https://aahora.ahsanali.bond/icon-192.png'), 'Expected public AAHORA logo URL');
    assert.ok(html.includes('border:2px solid #7654F6'), 'Expected framed border around header logo');
    assert.ok(html.includes('AAHORA TECHNOLOGIES'), 'Expected footer brand lockup');
    assert.ok(html.includes('Privacy Policy') && html.includes('Terms of Service'), 'Expected legal links');
  }

  assert.ok(!otpHtml.includes('<script>'), 'Must escape HTML in recipient name');
  assert.ok(otpHtml.includes('482910'));
  assert.ok(receiptHtml.includes('AAH-991122') && receiptHtml.includes('Rs. 1,387'));
  assert.ok(!supportHtml.includes('<help>') && supportHtml.includes('Line one<br/>Line two'));
});


