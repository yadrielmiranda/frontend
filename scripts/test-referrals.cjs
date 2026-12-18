const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/referrals.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
const context = { exports: {}, Intl };
vm.runInNewContext(compiled, context);
const { normalizeReferralMoney, validReferralWithdrawal, referralMoney, validAchRoutingNumber } = context.exports;

for (const [value, normalized] of [
  ['8000', '8000.00'], ['5320.64', '5320.64'], ['0.01', '0.01'], [' 0024.1 ', '24.10'], ['0', '0.00'],
  ['9007199254740991', '9007199254740991.00'], ['70368744177664.01', '70368744177664.01'],
  ['9999999999999999.99', '9999999999999999.99'],
]) assert.equal(normalizeReferralMoney(value), normalized);
for (const value of ['-1', '0.001', '1e3', 'Infinity', '1,000.00', '', '10000000000000000']) assert.equal(normalizeReferralMoney(value), null);
assert.equal(referralMoney('9999999999999999.99'), '$9,999,999,999,999,999.99');
assert.equal(referralMoney('70368744177664.01'), '$70,368,744,177,664.01');
const range = { minimum: '70368744177664.01', maximum: '70368744177664.02' };
for (const value of ['70368744177664.01', '70368744177664.02']) assert.ok(validReferralWithdrawal(value, range));
for (const value of ['70368744177664.00', '70368744177664.03', '0.00', '-1']) assert.ok(!validReferralWithdrawal(value, range));
for (const unavailable of [null, undefined, {}, { minimum: '0.01', maximum: 'NaN' }])
  assert.ok(!validReferralWithdrawal('1', unavailable));
assert.ok(validReferralWithdrawal('0.01', { minimum: '0.01', maximum: '0.01' }));
assert.equal(validAchRoutingNumber('021000021'), true);
assert.equal(validAchRoutingNumber('021000022'), false);
assert.equal(validAchRoutingNumber('000000000'), false);
assert.equal(validAchRoutingNumber('21000021'), false);

// Render the same SVG writer used by the page, then decode its actual pixels.
// The minimal DOM collects SVG rects only; no browser, network, or bank data.
global.document = { createElementNS: (_ns, tag) => ({ tag, attributes: {}, children: [],
  setAttribute(name, value) { this.attributes[name] = value; },
  appendChild(child) { this.children.push(child); },
}) };
const { BrowserQRCodeSvgWriter } = require('@zxing/browser');
const { BitMatrix, QRCodeReader, DecodeHintType } = require('@zxing/library');
for (const url of ['https://example.test/login/register?ref=abcdefghijklmnopqrstuvwx', 'http://192.0.2.1:3000/login/register?ref=abc_def-ghi_jkl-mno_pqrst']) {
  const svg = new BrowserQRCodeSvgWriter().write(url, 224, 224);
  const pixels = new BitMatrix(Number(svg.attributes.width), Number(svg.attributes.height));
  for (const rect of svg.children) {
    const { x, y, width, height } = rect.attributes;
    pixels.setRegion(Number(x), Number(y), Number(width), Number(height));
  }
  const decoded = new QRCodeReader().decode({ getBlackMatrix: () => pixels }, new Map([[DecodeHintType.PURE_BARCODE, true]]));
  assert.equal(decoded.getText(), url);
}
delete global.document;
console.log('Referral amount validation, ACH routing validation, and QR roundtrip checks passed.');
