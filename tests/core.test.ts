import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import {
  computeHmacWebhookSignature,
  createRateLimiter,
  generateOtpCode,
  hashOtpCode,
  hashPassword,
  isPrivateOrReservedIp,
  isSafeRedirectTarget,
  isValidDomain,
  isValidIpOrCidr,
  normalizePaymentId,
  stripDangerousKeys,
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
  BRAND_TAGLINE,
  buildToolSeoContent,
  generateRobotsTxt,
  generateSitemapXml,
  getCanonicalOrigin,
  isKnownSpaRoute,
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

test('Generated Apps Script enforces NayaPay DKIM verification, TID rules, subject parsing, lock, and done_ dedupe', async () => {
  const vm = await import('node:vm');
  const { generateAppsScriptCode } = await import('../src/lib/appsScriptTemplate.ts');
  const script = generateAppsScriptCode('https://aahora.ahsanali.bond', '03346920422');
  assert.ok(script.includes('from:service@nayapay.com subject:"You got Rs" newer_than:5d'));
  assert.ok(script.includes('from:service@nayapay.com subject:"You got Rs" newer_than:2d'));
  assert.ok(script.includes('Only NayaPay'));
  assert.ok(script.includes('LockService.getScriptLock()'));

  const propStore: Record<string, string> = {
    AAHORA_WEBHOOK_SECRET: 'test-webhook-secret-value-123456',
    done_oldmsg: String(Date.now() - 8 * 24 * 60 * 60 * 1000),
    done_fresh: String(Date.now() - 1 * 24 * 60 * 60 * 1000),
  };
  const postedPayloads: Array<Record<string, unknown>> = [];
  let lockBusy = false;
  let lockReleasedCount = 0;

  const makeMockMsg = (opts: {
    id: string;
    from?: string;
    rawHeaders?: string;
    subject?: string;
    plain?: string;
    html?: string;
  }) => ({
    getId: () => opts.id,
    getFrom: () => opts.from ?? 'NayaPay <service@nayapay.com>',
    getRawContent: () =>
      (opts.rawHeaders ??
        'Authentication-Results: mx.google.com;\r\n       dkim=pass header.i=@nayapay.com header.s=selector1') +
      '\r\n\r\nBody',
    getSubject: () => opts.subject ?? 'You got Rs. 1,387 from Ahsan Ali 🎉',
    getPlainBody: () => opts.plain ?? '',
    getBody: () => opts.html ?? '',
    getDate: () => new Date('2026-12-28T10:10:00Z'),
  });

  const genuineMsg = makeMockMsg({
    id: 'msg-genuine-1',
    plain: 'Transaction ID\nTMICFBPK281227060811215038\nAmount Received Rs. 1,387',
  });
  const spoofAddrMsg = makeMockMsg({
    id: 'msg-spoof-addr',
    from: 'Attacker <attacker@evil.com>',
    plain: 'Transaction ID\nTMICFBPK281227060811215099\nAmount Received Rs. 1,387',
  });
  const failedDkimMsg = makeMockMsg({
    id: 'msg-fail-dkim',
    rawHeaders: 'Authentication-Results: mx.google.com; dkim=fail header.i=@nayapay.com',
    plain: 'Transaction ID\nTMICFBPK281227060811215088\nAmount Received Rs. 1,387',
  });

  const mockThread = {
    getMessages: () => [genuineMsg, spoofAddrMsg, failedDkimMsg],
    addLabel: () => {},
  };

  const ctx = vm.createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => (k in propStore ? propStore[k] : null),
        setProperty: (k: string, v: string) => {
          propStore[k] = v;
        },
        deleteProperty: (k: string) => {
          delete propStore[k];
        },
        getProperties: () => ({ ...propStore }),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => !lockBusy,
        releaseLock: () => {
          lockReleasedCount += 1;
        },
      }),
    },
    GmailApp: {
      getUserLabelByName: () => ({}),
      createLabel: () => ({}),
      search: () => [mockThread],
    },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      computeHmacSha256Signature: () => [1, 2, 3, 4],
    },
    UrlFetchApp: {
      fetch: (_url: string, init: { payload: string }) => {
        postedPayloads.push(JSON.parse(init.payload) as Record<string, unknown>);
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ ok: true }),
        };
      },
    },
    Logger: { log: () => {} },
  });

  vm.runInContext(
    script
      .replace(/const AAHORA_WEBHOOK_URL =/, 'var AAHORA_WEBHOOK_URL =')
      .replace(/const ACCOUNT_WATCH_NUMBER =/, 'var ACCOUNT_WATCH_NUMBER =')
      .replace(/const GMAIL_LABEL_NAME =/, 'var GMAIL_LABEL_NAME ='),
    ctx
  );

  // Security: isGenuineNayaPay_ allows only service@nayapay.com + mx.google.com dkim=pass header.i=@nayapay.com
  assert.equal(vm.runInContext('isGenuineNayaPay_(arg)', Object.assign(ctx, { arg: genuineMsg })), true);
  assert.equal(vm.runInContext('isGenuineNayaPay_(arg)', Object.assign(ctx, { arg: spoofAddrMsg })), false);
  assert.equal(vm.runInContext('isGenuineNayaPay_(arg)', Object.assign(ctx, { arg: failedDkimMsg })), false);
  assert.equal(
    vm.runInContext(
      'isGenuineNayaPay_(arg)',
      Object.assign(ctx, {
        arg: makeMockMsg({
          id: 'subdom',
          rawHeaders: 'Authentication-Results: mx.google.com; dkim=pass header.i=@mail.nayapay.com',
        }),
      })
    ),
    true
  );

  // Real NayaPay Cha-Ching multi-line body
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
    `extractPaymentFields_(${JSON.stringify('Cha-Ching! You received Rs. 1,387')}, ${JSON.stringify(realEmailBody)}, '')`,
    ctx
  ) as { amountPkr: number | null; tid: string; tidLast11: string; refCode: string; senderName: string };

  assert.equal(extracted.amountPkr, 1387);
  assert.equal(extracted.tid, 'TMICFBPK281227060792680374');
  assert.equal(extracted.tidLast11, '60792680374');
  assert.equal(extracted.senderName, 'Ahsan Ali (easypaisa Bank - Raast)');

  // "Instant" must NOT match STAN inside labelRe; lookahead must still let Transaction ID match
  const instantBody = [
    'Instant transfer completed 11223344556677',
    'Transaction ID',
    'TMICFBPK281227060811215038',
    'Amount Received: Rs. 1,387',
  ].join('\n');
  const instantRes = vm.runInContext(
    `extractPaymentFields_('Cha-Ching!', ${JSON.stringify(instantBody)}, '')`,
    ctx
  ) as { tid: string };
  assert.equal(instantRes.tid, 'TMICFBPK281227060811215038');

  // Tier 3 standalone numbers must NOT become a TID (empty string for manual review)
  const standaloneOnly = vm.runInContext(
    `extractPaymentFields_('Alert', 'Rs. 1,387\\n9988776655443322', '')`,
    ctx
  ) as { tid: string; amountPkr: number | null };
  assert.equal(standaloneOnly.tid, '');
  assert.equal(standaloneOnly.amountPkr, null, 'Line-by-line any-Rs fallback must be removed');

  // Subject "You got Rs. 1,387 from Ahsan Ali 🎉" sets amountPkr and senderName
  const subjRes = vm.runInContext(
    `extractPaymentFields_(${JSON.stringify('You got Rs. 1,387 from Ahsan Ali 🎉')}, 'No body details', '')`,
    ctx
  ) as { amountPkr: number | null; senderName: string; tid: string };
  assert.equal(subjRes.amountPkr, 1387);
  assert.equal(subjRes.senderName, 'Ahsan Ali');
  assert.equal(subjRes.tid, '');

  // Test single-line TMICFBPK281227060811215038 with Gmail bold asterisks + HTML <wbr>/zero-width chars
  const boldPlainBody = [
    '*AMOUNT DETAILS*',
    'Amount Received: Rs. 1,387',
    '*TRANSACTION DETAILS*',
    '*Transaction ID*',
    'TMICFBPK281227060811215038',
    'ADDITIONAL INFORMATION',
    'Raast ID / IBAN',
    '••••4854',
  ].join('\n');

  const htmlOnlyBody =
    '<table><tr><td>Amount Received</td><td>Rs. 1,387</td></tr>' +
    '<tr><td>Transaction ID</td><td><span>TMICFBPK281227</span><wbr/><span>060811&zwj;215038</span></td></tr>' +
    '<tr><td>Raast ID / IBAN</td><td>••••4854</td></tr></table>';

  const boldRes = vm.runInContext(
    `extractPaymentFields_('Cha-Ching!', ${JSON.stringify(boldPlainBody)}, '')`,
    ctx
  ) as { amountPkr: number | null; tid: string; tidLast11: string };
  assert.equal(boldRes.tid, 'TMICFBPK281227060811215038');
  assert.equal(boldRes.tidLast11, '60811215038');

  const htmlRes = vm.runInContext(
    `extractPaymentFields_('Cha-Ching!', '', ${JSON.stringify(htmlOnlyBody)})`,
    ctx
  ) as { amountPkr: number | null; tid: string; tidLast11: string };
  assert.equal(htmlRes.amountPkr, 1387);
  assert.equal(htmlRes.tid, 'TMICFBPK281227060811215038');
  assert.equal(htmlRes.tidLast11, '60811215038');

  // LockService + done_ dedupe + 7-day prune + force rescan behavior
  vm.runInContext('checkPaymentEmails()', ctx);
  assert.equal(postedPayloads.length, 1, 'Only DKIM-verified NayaPay email should post');
  assert.equal(postedPayloads[0].gmailMessageId, 'msg-genuine-1');
  assert.ok(propStore['done_msg-genuine-1'], 'done_ property set after successful post');
  assert.equal('done_oldmsg' in propStore, false, 'done_ older than 7 days must be deleted');
  assert.ok('done_fresh' in propStore, 'Recent done_ property should remain');
  assert.equal(lockReleasedCount, 1);

  // Second checkPaymentEmails() skips already-done message
  vm.runInContext('checkPaymentEmails()', ctx);
  assert.equal(postedPayloads.length, 1, 'Already-done message must be skipped when force=false');
  assert.equal(lockReleasedCount, 2);

  // Concurrent run skipped when tryLock(0) returns false
  lockBusy = true;
  vm.runInContext('rescanRecentPaymentEmails()', ctx);
  assert.equal(postedPayloads.length, 2, 'rescanRecentPaymentEmails sets force=true');
  vm.runInContext('checkPaymentEmails()', ctx);
  assert.equal(postedPayloads.length, 2, 'checkPaymentEmails skips when lock is held');
  lockBusy = false;

  const { extractTransactionIdFromText, tidDigitsMatchInSequence } = await import('../src/lib/paymentHelpers.ts');
  assert.equal(
    extractTransactionIdFromText(boldPlainBody, ['03346920422', 'PK09NAYA1234503346920422']),
    'TMICFBPK281227060811215038'
  );
  assert.equal(
    extractTransactionIdFromText(
      'Amount Received Rs. 1,387 Transaction ID\u00A0\nTMICFBPK2812270608\u200B11215038 ADDITIONAL INFORMATION',
      ['03346920422']
    ),
    'TMICFBPK281227060811215038'
  );
  assert.equal(extractTransactionIdFromText(instantBody, ['03346920422']), 'TMICFBPK281227060811215038');
  assert.equal(extractTransactionIdFromText('Rs. 1,387\n9988776655443322', ['03346920422']), '');

  // Regression tests: spaced, 3-chunk wrapped, prefix-split, trailing punctuation, date-line anti-corruption, and HTML entities
  const spacedRes = vm.runInContext(
    `extractPaymentFields_('You got Rs. 1,387 from Ahsan 🎉', 'Amount Received Rs. 1,387\\nTransaction ID\\nTMICFBPK 281227060811215038\\n28 Dec 2026\\n03:10 PM', '')`,
    ctx
  ) as { tid: string; tidLast11: string };
  assert.equal(spacedRes.tid, 'TMICFBPK281227060811215038');
  assert.equal(spacedRes.tidLast11, '60811215038');

  const threeChunkRes = vm.runInContext(
    `extractPaymentFields_('You got Rs. 1,387 from Ahsan 🎉', 'Amount Received Rs. 1,387\\nTransaction ID\\nTMICFBPK281227\\n060811\\n215038\\n29-12-2026', '')`,
    ctx
  ) as { tid: string; tidLast11: string };
  assert.equal(threeChunkRes.tid, 'TMICFBPK281227060811215038');
  assert.equal(threeChunkRes.tidLast11, '60811215038');

  const prefixSplitRes = vm.runInContext(
    `extractPaymentFields_('You got Rs. 1,387 from Ahsan 🎉', 'Amount Received Rs. 1,387\\nTransaction ID:\\nTMICFBPK\\n281227060811215038\\n28Dec2026', '')`,
    ctx
  ) as { tid: string; tidLast11: string };
  assert.equal(prefixSplitRes.tid, 'TMICFBPK281227060811215038');
  assert.equal(prefixSplitRes.tidLast11, '60811215038');

  const entityHtmlRes = vm.runInContext(
    `extractPaymentFields_('Cha-Ching!', '', '<table><tr><td>Amount Received</td><td>Rs. 1,387</td></tr><tr><td>Transaction ID</td><td>TMICFBPK281227&#8204;060811&#x200d;215038.</td></tr></table>')`,
    ctx
  ) as { tid: string; tidLast11: string };
  assert.equal(entityHtmlRes.tid, 'TMICFBPK281227060811215038');
  assert.equal(entityHtmlRes.tidLast11, '60811215038');

  assert.equal(
    extractTransactionIdFromText('Transaction ID\nTMICFBPK281227060811215038\n29-12-2026\n03:10 PM', ['03346920422']),
    'TMICFBPK281227060811215038'
  );
  assert.equal(
    extractTransactionIdFromText('Transaction ID\nTMICFBPK\n281227060811215038\n28Dec2026', ['03346920422']),
    'TMICFBPK281227060811215038'
  );

  // Sequence matching: last 11 digits, different prefix, contiguous 11+ digit slice, reject short/mismatch
  assert.equal(tidDigitsMatchInSequence('60811215038', 'TMICFBPK281227060811215038'), true);
  assert.equal(tidDigitsMatchInSequence('RA-281227060811215038', 'TMICFBPK281227060811215038'), true);
  assert.equal(tidDigitsMatchInSequence('281227060811', 'TMICFBPK281227060811215038'), true);
  assert.equal(tidDigitsMatchInSequence('0608112150', 'TMICFBPK281227060811215038'), false);
  assert.equal(tidDigitsMatchInSequence('99999999999', 'TMICFBPK281227060811215038'), false);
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

test('Server payment webhook strictly verifies HMAC, rejects old timestamps, enforces unique TID/gmailMessageId, and requires amount match', async () => {
  const {
    createPaymentUniqueIndices,
    doesPaymentAmountMatch,
    findMatchingOrderForGmailEvent,
    processAppsScriptWebhookPayload,
    recordClaimedTid,
    verifyWebhookHmacRequest,
  } = await import('../server/paymentGateway.ts');
  const typeMod = await import('../server/storeTypes.ts');
  type DataStore = import('../server/storeTypes.ts').DataStore;
  type StoredPaymentOrder = import('../server/storeTypes.ts').StoredPaymentOrder;
  void typeMod;

  const secret = 'test-webhook-secret-value-123456';
  const body = JSON.stringify({ event: 'ping' });
  const nowSec = Math.floor(Date.now() / 1000);
  const validSig = computeHmacWebhookSignature(String(nowSec), body, secret);

  assert.equal(
    verifyWebhookHmacRequest({
      timestampHeader: String(nowSec),
      signatureHeader: validSig,
      rawBody: body,
      webhookSecret: secret,
    }).ok,
    true
  );

  // Old timestamp (> 300s) rejected
  const oldTs = String(nowSec - 301);
  const oldSig = computeHmacWebhookSignature(oldTs, body, secret);
  assert.equal(
    verifyWebhookHmacRequest({
      timestampHeader: oldTs,
      signatureHeader: oldSig,
      rawBody: body,
      webhookSecret: secret,
    }).ok,
    false
  );

  // Tampered or missing signature rejected
  assert.equal(
    verifyWebhookHmacRequest({
      timestampHeader: String(nowSec),
      signatureHeader: 'deadbeef'.repeat(8),
      rawBody: body,
      webhookSecret: secret,
    }).ok,
    false
  );

  // Mandatory amount match: never approve null, zero, or underpaid amounts
  assert.equal(doesPaymentAmountMatch(null, 1387), false);
  assert.equal(doesPaymentAmountMatch(0, 1387), false);
  assert.equal(doesPaymentAmountMatch(1200, 1387), false);
  assert.equal(doesPaymentAmountMatch(1387, 1387), true);

  const mockStore = {
    users: [],
    sessions: [],
    pendingRegistrations: [],
    paymentOrders: [
      {
        id: 'order-1',
        referenceCode: 'AAH-111111',
        userId: 'u-1',
        userEmail: 'u1@example.com',
        userName: 'User One',
        plan: 'pro',
        billingCycle: 'monthly',
        amountUsd: 4.99,
        amountPkr: 1387,
        tid: 'TMICFBPK281227060811215038',
        tidLast11: '60811215038',
        senderAccount: '',
        paymentNote: '',
        status: 'submitted',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
      {
        id: 'order-2',
        referenceCode: 'AAH-222222',
        userId: 'u-2',
        userEmail: 'u2@example.com',
        userName: 'User Two',
        plan: 'pro',
        billingCycle: 'monthly',
        amountUsd: 4.99,
        amountPkr: 1387,
        tid: 'TMICFBPK281227060811215038',
        tidLast11: '60811215038',
        senderAccount: '',
        paymentNote: '',
        status: 'submitted',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
      {
        id: 'order-3',
        referenceCode: 'AAH-333333',
        userId: 'u-3',
        userEmail: 'u3@example.com',
        userName: 'User Three',
        plan: 'business',
        billingCycle: 'annual',
        amountUsd: 99.99,
        amountPkr: 27797,
        tid: 'NP99887766554',
        tidLast11: '99887766554',
        senderAccount: '',
        paymentNote: '',
        status: 'submitted',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
    ] as StoredPaymentOrder[],
    gmailEvents: [],
    seenGmailMessageIds: [],
    usedPaymentTids: [],
    paymentSettings: {
      accountName: 'Ahsan Ali',
      accountNumber: '03346920422',
      nayapayId: 'ahsan.ali.wadani@nayapay',
      pkrPerUsd: 278,
      qrUrl: '/assets/nayapay-qr.png',
    },
  } as unknown as DataStore;

  const indices = createPaymentUniqueIndices(mockStore);

  // Null or underpaid amount must NOT match order-3
  assert.equal(
    findMatchingOrderForGmailEvent(mockStore, indices, {
      extractedTid: 'NP99887766554',
      extractedTidLast11: '99887766554',
      extractedReference: 'AAH-333333',
      extractedAmountPkr: null,
      subject: 'Payment',
      snippet: 'Transaction ID NP99887766554',
    }),
    undefined
  );
  assert.equal(
    findMatchingOrderForGmailEvent(mockStore, indices, {
      extractedTid: 'NP99887766554',
      extractedTidLast11: '99887766554',
      extractedReference: 'AAH-333333',
      extractedAmountPkr: 1387,
      subject: 'Payment Rs. 1,387',
      snippet: 'Transaction ID NP99887766554 Amount Received Rs. 1,387',
    }),
    undefined
  );

  let activations = 0;
  const hooks = {
    activatePaidOrder: (order: StoredPaymentOrder, _via: 'gmail_apps_script' | 'admin', gmailEventId?: string) => {
      activations += 1;
      order.status = 'verified';
      order.matchedGmailEventId = gmailEventId;
      recordClaimedTid(mockStore, indices, order.tid, order.tidLast11 || '');
    },
    addAudit: () => {},
    addNotification: () => {},
    dispatchOutboundWebhooks: () => {},
    saveStore: () => {},
  };

  // First webhook with valid TID & matching amount approves order-1 once
  const first = processAppsScriptWebhookPayload(
    mockStore,
    indices,
    {
      event: 'gmail_payment',
      gmailMessageId: 'gmail-msg-1',
      subject: 'You got Rs. 1,387 from Ahsan Ali 🎉',
      extractedAmountPkr: 1387,
      extractedTid: 'TMICFBPK281227060811215038',
      extractedTidLast11: '60811215038',
      snippet: 'Amount Received Rs. 1,387 Transaction ID TMICFBPK281227060811215038',
    },
    hooks
  );
  assert.equal(first.status, 200);
  assert.equal(first.body.matchStatus, 'matched');
  assert.equal(first.body.matchedOrderId, 'order-1');
  assert.equal(activations, 1);

  // Replay of same gmailMessageId is rejected idempotently without approving order-2
  const replaySameMsg = processAppsScriptWebhookPayload(
    mockStore,
    indices,
    {
      event: 'gmail_payment',
      gmailMessageId: 'gmail-msg-1',
      subject: 'You got Rs. 1,387 from Ahsan Ali 🎉',
      extractedAmountPkr: 1387,
      extractedTid: 'TMICFBPK281227060811215038',
      extractedTidLast11: '60811215038',
    },
    hooks
  );
  assert.equal(replaySameMsg.body.duplicate, true);
  assert.equal(activations, 1);

  // Different gmailMessageId reusing same TID is rejected as duplicate_tid without approving order-2
  const replaySameTid = processAppsScriptWebhookPayload(
    mockStore,
    indices,
    {
      event: 'gmail_payment',
      gmailMessageId: 'gmail-msg-2',
      subject: 'You got Rs. 1,387 from Ahsan Ali 🎉',
      extractedAmountPkr: 1387,
      extractedTid: 'TMICFBPK281227060811215038',
      extractedTidLast11: '60811215038',
    },
    hooks
  );
  assert.equal(replaySameTid.body.status, 'duplicate_tid');
  assert.equal(replaySameTid.body.duplicate, true);
  assert.equal(mockStore.paymentOrders[1].status, 'submitted');
  assert.equal(activations, 1);
});

test('Google OAuth state, OIDC nonce, ID token validation, account linking, CSRF, and security boundaries', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const crypto = await import('node:crypto');
  const {
    DEFAULT_GOOGLE_CLIENT_ID,
    buildGoogleAuthorizationUrl,
    consumeGoogleOAuthState,
    createGoogleOAuthState,
    exchangeAndVerifyGoogleCode,
    getSessionCookieOptions,
    isAllowedMutationOrigin,
    renderGoogleCallbackHtml,
    resolveGoogleOAuthConfig,
    resolveOrCreateGoogleUser,
    sanitizeSafeRedirectTarget,
    verifyGoogleIdTokenPayload,
  } = await import('../server/googleAuth.ts');
  type DataStore = import('../server/storeTypes.ts').DataStore;

  // 1. Callback URL & config resolution
  const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
  const prevCb = process.env.GOOGLE_CALLBACK_URL;
  const prevApp = process.env.APP_URL;
  try {
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    process.env.GOOGLE_CALLBACK_URL = 'https://aahora.ahsanali.bond/auth/google/callback';
    const prodCfg = resolveGoogleOAuthConfig();
    assert.equal(prodCfg.clientId, DEFAULT_GOOGLE_CLIENT_ID);
    assert.equal(prodCfg.callbackUrl, 'https://aahora.ahsanali.bond/auth/google/callback');
    assert.equal(prodCfg.configured, true);

    delete process.env.GOOGLE_CALLBACK_URL;
    process.env.APP_URL = 'https://preview.example.run.app';
    const previewCfg = resolveGoogleOAuthConfig();
    assert.equal(previewCfg.callbackUrl, 'https://preview.example.run.app/auth/google/callback');

    process.env.GOOGLE_CLIENT_SECRET = '';
    assert.equal(resolveGoogleOAuthConfig().configured, false);
  } finally {
    if (prevSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = prevSecret;
    if (prevCb === undefined) delete process.env.GOOGLE_CALLBACK_URL;
    else process.env.GOOGLE_CALLBACK_URL = prevCb;
    if (prevApp === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevApp;
  }

  // 2. OAuth state & cookie nonce binding + single-use replay rejection
  const issued = createGoogleOAuthState('login', '/#/pricing');
  assert.ok(issued.state && issued.stateNonce && issued.oidcNonce);
  const authUrl = buildGoogleAuthorizationUrl(
    {
      clientId: DEFAULT_GOOGLE_CLIENT_ID,
      clientSecret: 'test-secret',
      callbackUrl: 'https://aahora.ahsanali.bond/auth/google/callback',
      configured: true,
    },
    { state: issued.state, oidcNonce: issued.oidcNonce }
  );
  assert.ok(authUrl.includes('accounts.google.com/o/oauth2/v2/auth'));
  assert.ok(authUrl.includes(encodeURIComponent('https://aahora.ahsanali.bond/auth/google/callback')));
  assert.ok(authUrl.includes(`nonce=${encodeURIComponent(issued.oidcNonce)}`));

  // Missing or mismatched cookie nonce fails and consumes state
  const badCookie = createGoogleOAuthState('login', '/#/pricing');
  assert.equal(consumeGoogleOAuthState(badCookie.state, 'wrong-cookie-nonce').ok, false);
  assert.equal(consumeGoogleOAuthState(badCookie.state, badCookie.stateNonce).ok, false, 'State must be single-use');

  // Valid state succeeds once, then replay fails
  const validConsume = consumeGoogleOAuthState(issued.state, issued.stateNonce);
  assert.equal(validConsume.ok, true);
  if (!validConsume.ok) throw new Error('Expected valid state');
  assert.equal(validConsume.redirectTo, '/#/pricing');
  assert.equal(consumeGoogleOAuthState(issued.state, issued.stateNonce).ok, false);

  // 3. OIDC ID token & nonce verification (including invalid/expired/aud/iss/unverified/nonce mismatch)
  const expectedNonceHash = crypto.createHash('sha256').update(issued.oidcNonce, 'utf8').digest('hex');
  const futureExp = Math.floor(Date.now() / 1000) + 3600;

  const okToken = await exchangeAndVerifyGoogleCode(
    {
      clientId: DEFAULT_GOOGLE_CLIENT_ID,
      clientSecret: 'test-secret',
      callbackUrl: 'https://aahora.ahsanali.bond/auth/google/callback',
      configured: true,
    },
    'auth-code-123',
    expectedNonceHash,
    {
      getToken: async () => ({ tokens: { id_token: 'signed.id.token', access_token: 'secret-access-token' } as { id_token: string } }),
      verifyIdToken: async () => ({
        getPayload: () => ({
          aud: DEFAULT_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: futureExp,
          sub: 'google-sub-1001',
          email: 'Ahsan.User@example.com',
          email_verified: true,
          name: 'Ahsan User',
          picture: 'https://lh3.googleusercontent.com/a/avatar-test',
          nonce: issued.oidcNonce,
        }),
      }),
    }
  );
  assert.equal(okToken.ok, true);
  if (!okToken.ok) throw new Error('Expected verified Google profile');
  assert.equal(okToken.profile.email, 'ahsan.user@example.com');
  assert.equal(okToken.profile.sub, 'google-sub-1001');

  // Unverified email rejected
  assert.equal(
    (
      await verifyGoogleIdTokenPayload(
        {
          aud: DEFAULT_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: futureExp,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: false,
          nonce: issued.oidcNonce,
        },
        DEFAULT_GOOGLE_CLIENT_ID,
        expectedNonceHash
      )
    ).ok,
    false
  );

  // Expired, wrong audience, wrong issuer, wrong nonce rejected
  assert.equal(
    (
      await verifyGoogleIdTokenPayload(
        {
          aud: DEFAULT_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: Math.floor(Date.now() / 1000) - 60,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
          nonce: issued.oidcNonce,
        },
        DEFAULT_GOOGLE_CLIENT_ID,
        expectedNonceHash
      )
    ).ok,
    false
  );
  assert.equal(
    (
      await verifyGoogleIdTokenPayload(
        {
          aud: 'other-client.apps.googleusercontent.com',
          iss: 'https://accounts.google.com',
          exp: futureExp,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
          nonce: issued.oidcNonce,
        },
        DEFAULT_GOOGLE_CLIENT_ID,
        expectedNonceHash
      )
    ).ok,
    false
  );
  assert.equal(
    (
      await verifyGoogleIdTokenPayload(
        {
          aud: DEFAULT_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: futureExp,
          sub: 'sub-1',
          email: 'u@example.com',
          email_verified: true,
          nonce: 'wrong-oidc-nonce',
        },
        DEFAULT_GOOGLE_CLIENT_ID,
        expectedNonceHash
      )
    ).ok,
    false
  );

  // 4. Account resolution, duplicate prevention, linking, banned/deleted/registrationOpen checks
  const existingPasswordHash = hashPassword('ExistingPass123!');
  const testStore = {
    users: [
      {
        id: 'u-existing-verified',
        email: 'verified@example.com',
        name: 'Verified User',
        passwordHash: existingPasswordHash,
        authProviders: ['password'],
        role: 'user',
        plan: 'pro',
        billingCycle: 'annual',
        emailVerified: true,
        createdAt: new Date().toISOString(),
        favorites: ['merge-pdf'],
        storageUsedBytes: 120,
      },
      {
        id: 'u-unverified',
        email: 'unverified@example.com',
        name: 'Unverified User',
        passwordHash: existingPasswordHash,
        role: 'user',
        plan: 'free',
        billingCycle: 'monthly',
        emailVerified: false,
        createdAt: new Date().toISOString(),
        favorites: [],
        storageUsedBytes: 0,
      },
      {
        id: 'u-banned',
        email: 'banned@example.com',
        name: 'Banned User',
        passwordHash: '',
        googleId: 'sub-banned',
        role: 'user',
        plan: 'free',
        billingCycle: 'monthly',
        emailVerified: true,
        banned: true,
        banReason: 'Abuse',
        createdAt: new Date().toISOString(),
        favorites: [],
        storageUsedBytes: 0,
      },
      {
        id: 'u-deleted',
        email: 'deleted@example.com',
        name: 'Deleted User',
        passwordHash: '',
        googleId: 'sub-deleted',
        deletedAt: new Date().toISOString(),
        role: 'user',
        plan: 'free',
        billingCycle: 'monthly',
        emailVerified: true,
        createdAt: new Date().toISOString(),
        favorites: [],
        storageUsedBytes: 0,
      },
    ],
    sessions: [],
    siteSettings: { registrationOpen: true },
  } as unknown as DataStore;

  const hooks = {
    addAudit: () => {},
    addNotification: () => {},
    dispatchOutboundWebhooks: () => {},
  };

  // New Google user registration
  const regRes = resolveOrCreateGoogleUser(testStore, okToken.profile, hooks);
  assert.equal(regRes.ok, true);
  if (!regRes.ok) throw new Error('Expected new Google user creation');
  assert.equal(regRes.action, 'registered_google');
  assert.equal(regRes.user.passwordHash, '');
  assert.equal(verifyPassword('anything', regRes.user.passwordHash), false, 'Google-only empty passwordHash must never verify');
  assert.deepEqual(regRes.user.authProviders, ['google']);

  // Existing Google user logs in without duplicate creation
  const reloginRes = resolveOrCreateGoogleUser(testStore, okToken.profile, hooks);
  assert.equal(reloginRes.ok, true);
  if (!reloginRes.ok) throw new Error('Expected existing Google login');
  assert.equal(reloginRes.action, 'login_google');
  assert.equal(testStore.users.filter((u) => u.email === 'ahsan.user@example.com').length, 1);

  // Verified email account links Google without overwriting passwordHash or plan
  const linkRes = resolveOrCreateGoogleUser(
    testStore,
    {
      sub: 'google-sub-verified-1',
      email: 'verified@example.com',
      emailVerified: true,
      name: 'Google Name Should Not Clobber',
      avatarUrl: 'https://lh3.googleusercontent.com/a/v1',
    },
    hooks
  );
  assert.equal(linkRes.ok, true);
  if (!linkRes.ok) throw new Error('Expected verified account linking');
  assert.equal(linkRes.action, 'linked_existing');
  assert.equal(linkRes.user.passwordHash, existingPasswordHash);
  assert.equal(verifyPassword('ExistingPass123!', linkRes.user.passwordHash), true);
  assert.equal(linkRes.user.plan, 'pro');
  assert.equal(linkRes.user.name, 'Verified User');
  assert.deepEqual(linkRes.user.authProviders, ['password', 'google']);

  // Different Google sub for same email is blocked (prevents hijacking)
  const conflictRes = resolveOrCreateGoogleUser(
    testStore,
    { sub: 'different-google-sub', email: 'verified@example.com', emailVerified: true, name: 'Attacker' },
    hooks
  );
  assert.equal(conflictRes.ok, false);
  if (conflictRes.ok) throw new Error('Expected conflict error');
  assert.equal(conflictRes.status, 409);

  // Unverified local account refuses automatic Google linking
  const unverifiedRes = resolveOrCreateGoogleUser(
    testStore,
    { sub: 'sub-for-unverified', email: 'unverified@example.com', emailVerified: true, name: 'User' },
    hooks
  );
  assert.equal(unverifiedRes.ok, false);
  if (unverifiedRes.ok) throw new Error('Expected unverified block');
  assert.equal(unverifiedRes.status, 409);

  // Banned & soft-deleted users blocked
  const bannedRes = resolveOrCreateGoogleUser(
    testStore,
    { sub: 'sub-banned', email: 'banned@example.com', emailVerified: true, name: 'Banned' },
    hooks
  );
  assert.equal(bannedRes.ok, false);
  const deletedRes = resolveOrCreateGoogleUser(
    testStore,
    { sub: 'sub-deleted', email: 'deleted@example.com', emailVerified: true, name: 'Deleted' },
    hooks
  );
  assert.equal(deletedRes.ok, false);

  // Registration closed blocks brand-new Google users
  testStore.siteSettings.registrationOpen = false;
  const closedRes = resolveOrCreateGoogleUser(
    testStore,
    { sub: 'sub-brand-new', email: 'brandnew@example.com', emailVerified: true, name: 'New' },
    hooks
  );
  assert.equal(closedRes.ok, false);

  // 5. Redirect sanitization, callback HTML XSS safety, cookie flags & CSRF Origin check
  assert.equal(sanitizeSafeRedirectTarget('/#/pricing'), '/#/pricing');
  assert.equal(sanitizeSafeRedirectTarget('#/tool/merge-pdf'), '/#/tool/merge-pdf');
  assert.equal(sanitizeSafeRedirectTarget('https://evil.com/phish'), '/#/dashboard/overview');
  assert.equal(sanitizeSafeRedirectTarget('//evil.com/phish'), '/#/dashboard/overview');
  assert.equal(sanitizeSafeRedirectTarget('javascript:alert(1)'), '/#/dashboard/overview');

  const htmlOut = renderGoogleCallbackHtml({
    ok: false,
    redirectTo: 'https://evil.com',
    errorMessage: '<script>alert(1)</script>',
  });
  assert.ok(!htmlOut.includes('<script>alert(1)</script>'));
  assert.ok(htmlOut.includes('AAHORA_OAUTH_ERROR'));
  assert.ok(!htmlOut.includes('secret-access-token'));

  const httpsReqMock = {
    secure: true,
    headers: { 'x-forwarded-proto': 'https', origin: 'https://evil.com' },
    get: (h: string) => (h.toLowerCase() === 'origin' ? 'https://evil.com' : 'aahora.ahsanali.bond'),
  } as unknown as import('express').Request;
  const cookieOpts = getSessionCookieOptions(httpsReqMock);
  assert.equal(cookieOpts.httpOnly, true);
  assert.equal(cookieOpts.secure, true);
  assert.equal(cookieOpts.sameSite, 'none');
  assert.equal('partitioned' in cookieOpts, false);
  assert.equal(isAllowedMutationOrigin(httpsReqMock), false);

  const validOriginReqMock = {
    secure: true,
    headers: { 'x-forwarded-proto': 'https', origin: 'https://aahora.ahsanali.bond' },
    get: (h: string) => (h.toLowerCase() === 'origin' ? 'https://aahora.ahsanali.bond' : 'aahora.ahsanali.bond'),
  } as unknown as import('express').Request;
  assert.equal(isAllowedMutationOrigin(validOriginReqMock), true);

  // 6. Nginx & env template consistency
  const nginxConf = fs.readFileSync(path.resolve(process.cwd(), 'deploy/nginx.conf'), 'utf8');
  assert.ok(nginxConf.includes('proxy_set_header X-Forwarded-Proto $scheme'));
  assert.ok(nginxConf.includes('proxy_pass http://aahora:3000'));
  const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
  assert.ok(envExample.includes(`GOOGLE_CLIENT_ID=${DEFAULT_GOOGLE_CLIENT_ID}`));
  assert.ok(envExample.includes('GOOGLE_CALLBACK_URL=https://aahora.ahsanali.bond/auth/google/callback'));
  assert.ok(envExample.includes('GOOGLE_CLIENT_SECRET='));
});

test('Production hardening helpers: SPA 404 detection, sitemap cookies/origin, IP/CIDR, safe redirects, prototype stripping, and bounded limiter', () => {
  // Brand & origin consistency
  assert.equal(BRAND_TAGLINE, 'One Platform. Endless Possibilities.');
  assert.equal(getCanonicalOrigin(), 'https://aahora.ahsanali.bond');

  const sitemap = generateSitemapXml('https://aahora.ahsanali.bond');
  assert.ok(sitemap.includes('<loc>https://aahora.ahsanali.bond/cookies</loc>'));

  // Known SPA route matcher (used by production wildcard to return real HTTP 404)
  assert.equal(isKnownSpaRoute('/'), true);
  assert.equal(isKnownSpaRoute('/tools'), true);
  assert.equal(isKnownSpaRoute('/tools/pdf'), true);
  assert.equal(isKnownSpaRoute('/tools/not-a-category'), false);
  assert.equal(isKnownSpaRoute('/tool/merge-pdf'), true);
  assert.equal(isKnownSpaRoute('/tool/nonexistent-tool'), false);
  assert.equal(isKnownSpaRoute('/cookies'), true);
  assert.equal(isKnownSpaRoute('/custom-guide', [{ path: '/custom-guide' }]), true);
  assert.equal(isKnownSpaRoute('/totally-missing-page'), false);
  assert.equal(isKnownSpaRoute('/missing.js'), false);
  assert.equal(isKnownSpaRoute('/admin', [], { allowDefaultAdmin: false, secretAdminSlug: 'aahora-vault-x9k2p7' }), false);
  assert.equal(isKnownSpaRoute('/admin/settings', [], { allowDefaultAdmin: false, secretAdminSlug: 'aahora-vault-x9k2p7' }), false);
  assert.equal(isKnownSpaRoute('/aahora-vault-x9k2p7', [], { allowDefaultAdmin: false, secretAdminSlug: 'aahora-vault-x9k2p7' }), true);
  assert.equal(isKnownSpaRoute('/aahora-vault-x9k2p7/settings', [], { allowDefaultAdmin: false, secretAdminSlug: 'aahora-vault-x9k2p7' }), true);

  // IP / CIDR validation
  assert.equal(isValidIpOrCidr('203.0.113.5'), true);
  assert.equal(isValidIpOrCidr('198.51.100.0/24'), true);
  assert.equal(isValidIpOrCidr('2001:db8::/32'), true);
  assert.equal(isValidIpOrCidr('::1'), true);
  assert.equal(isValidIpOrCidr('203.0.113.5/99'), false);
  assert.equal(isValidIpOrCidr('not-an-ip'), false);
  assert.equal(isValidIpOrCidr('1.2.3.4; rm -rf /'), false);

  // Safe redirect target validation
  assert.equal(isSafeRedirectTarget('/tools/pdf'), true);
  assert.equal(isSafeRedirectTarget('https://aahora.ahsanali.bond/pricing'), true);
  assert.equal(isSafeRedirectTarget('//evil.example/phish'), false);
  assert.equal(isSafeRedirectTarget('javascript:alert(1)'), false);
  assert.equal(isSafeRedirectTarget('/ok\r\nSet-Cookie: bad=1'), false);
  assert.equal(isSafeRedirectTarget('/\\evil.example'), false);

  // Prototype-pollution key stripping
  const rawJson = JSON.parse('{"siteTitle":"AAHORA","__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2}}') as Record<string, unknown>;
  const cleaned = stripDangerousKeys(rawJson);
  assert.equal(cleaned.siteTitle, 'AAHORA');
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, 'prototype'), false);

  // Bounded rate limiter enforces limit and never throws under bucket saturation
  const limiter = createRateLimiter(60_000, 2, 5);
  assert.equal(limiter('k1').allowed, true);
  assert.equal(limiter('k1').allowed, true);
  assert.equal(limiter('k1').allowed, false);
  for (let i = 0; i < 20; i++) {
    assert.equal(limiter(`ip-${i}`).allowed, true);
  }
});
