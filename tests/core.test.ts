import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import {
  hashPassword,
  isPrivateOrReservedIp,
  isValidDomain,
  validateSafeExternalUrl,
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
