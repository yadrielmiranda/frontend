/* Real React/RHF, customer fields and estimate save callbacks in an offline browser.
 * Requires the backend's Puppeteer installation (or Puppeteer in this repo).
 * Run: node scripts/test-estimate-customer-autosave.cjs
 * Optional: PUPPETEER_EXECUTABLE_PATH points to an installed Chrome executable. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-customer-autosave-'));
const sourceText = fs.readFileSync(path.join(root, 'src/components/estimates/estimate-form.tsx'), 'utf8');
const source = ts.createSourceFile('estimate-form.tsx', sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'EstimateForm');
function declaration(name, statements = component.body.statements) {
  const node = statements.find(statement => ts.isVariableStatement(statement) && statement.declarationList.declarations.some(declaration =>
    declaration.name.text === name || ts.isArrayBindingPattern(declaration.name) && declaration.name.elements.some(element => element.name?.text === name)));
  assert.ok(node, `Production declaration ${name} exists`);
  return node.getText(source);
}
function findNode(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => findNode(child, predicate));
}
const autosaveEffect = component.body.statements.find(node => ts.isExpressionStatement(node)
  && node.getText(source).startsWith('useEffect(') && node.getText(source).includes('headerAutosaveReadyRef'));
const customerFieldset = findNode(component, node => ts.isJsxElement(node)
  && node.openingElement.tagName.getText(source) === 'fieldset' && node.getText(source).includes('<CustomerDetailsCard'));
assert.ok(autosaveEffect && customerFieldset);
const details = findNode(component, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'EstimateDetailsLeft');
const taxProps = details.attributes.properties.filter(prop => ['customerTaxRateRegister','onCustomerTaxBlur'].includes(prop.name?.text));
assert.equal(taxProps.length, 2);
const left = ts.createSourceFile('estimate-details-left.tsx',
  fs.readFileSync(path.join(root, 'src/components/estimates/estimate-details-left.tsx'), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const taxField = findNode(left, node => ts.isJsxSelfClosingElement(node) && node.getText(left).includes('id="customerTaxRate"'));
assert.ok(taxField);

const entry = `import React, {useState,useCallback,useMemo,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {useForm,useWatch} from 'react-hook-form';
import {CustomerDetailsCard} from '@/components/estimates/customer-details-card';
import {editorNotice} from '@/lib/estimate-editor-language';
import {Input} from '@/components/ui/input';
function TaxField({customerTaxRateRegister,onCustomerTaxBlur}) {
 const estimateFieldClassName='';
 return ${taxField.getText(left)};
}
${declaration('ESTIMATE_HEADER_FIELDS', source.statements)}
window.saves=[];window.errors=[];window.requests=[];window.pending=[];window.mockMode='ok';
window.fetch=()=>{throw new Error('Network access is forbidden in this test')};
function Editor(){
 const [locale,setLocale]=useState('en');window.setEditorLocale=setLocale;
 const activeLocale=useRef(locale);activeLocale.current=locale;
 const {register,control,setValue,getValues,trigger,formState:{errors}}=useForm({defaultValues:{name:'Test',customerFirstName:'Before',customerLastName:'User',customerEmail:'',customerPhone:'',customerStreet:'',customerAddressLine2:'',customerCity:'',customerState:'',customerPostalCode:'',customerTaxRate:'0'}});
 const estimate={id:95};const readOnly=false,needsRecalculation=false,canUseCustomerPricing=true;
 const headerAutosaveReadyRef=useRef(false),headerAutosaveTimeoutRef=useRef(null),lastSavedHeaderRef=useRef(null),headerSaveQueueRef=useRef(Promise.resolve());
 ${declaration('headerSaveState')}
 const [savedEstimate,setPromotionEstimate]=useState({customerTaxPercent:'0'});const toast={error:message=>window.errors.push(message)};
 const updateEstimateHeader=async(id,payload)=>{
   window.requests.push(payload);
   if(window.mockMode==='fail')throw new Error('Simulated network failure');
   if(window.mockMode==='hold')await new Promise(resolve=>window.pending.push(resolve));
   window.saves.push(payload);
   return {id,...payload,customerTaxPercent:payload.customerTaxPercent==='2.675'?'2.68':payload.customerTaxPercent??window.otherTax??'0'};
 };
 ${declaration('customerTaxRatePercent')}
 ${declaration('taxInput')}
 ${declaration('previewTax')}
 window.previewTax=previewTax;
 ${declaration('watchedHeaderValues')}
 ${declaration('headerSnapshot')}
 ${declaration('buildEstimateHeaderPayload')}
 ${declaration('saveEstimateHeader')}
 ${declaration('flushEstimateHeaderAutosave')}
 ${autosaveEffect.getText(source)}
 window.saveState=headerSaveState;
 return <><input id="estimateName" {...register('name',{required:'Name required'})}/><TaxField ${taxProps.map(p=>p.getText(source)).join(' ')} />${customerFieldset.getText(source)}<button id="outside" type="button">Outside</button></>;
}
function App(){const [visible,setVisible]=useState(true);window.unmountEditor=()=>setVisible(false);return visible?<Editor/>:<p>Left editor</p>}
createRoot(document.getElementById('app')).render(<App/>);`;
fs.writeFileSync(path.join(temporary, 'entry.tsx'), entry);
fs.writeFileSync(path.join(temporary, 'loader.cjs'), `const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;}`);
fs.writeFileSync(path.join(temporary, 'api-stub.js'), 'export const isApiError=()=>false;export const autocompleteAddress=async()=>({suggestions:[]});export const getPlaceAddress=async()=>({});');

async function main() {
  const embedded = require('next/dist/compiled/webpack/webpack');
  embedded.init();
  await new Promise((resolve, reject) => embedded.webpack({
    mode: 'development', context: root, entry: path.join(temporary, 'entry.tsx'), devtool: false,
    output: { path: temporary, filename: 'bundle.js' },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'], modules: [path.join(root, 'node_modules'), 'node_modules'],
      alias: { '@/app/api/_base': path.join(temporary, 'api-stub.js'), '@/app/api/geo.api': path.join(temporary, 'api-stub.js'), '@': path.join(root, 'src') },
    },
    module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: [path.join(temporary, 'loader.cjs')] }] },
  }, (error, stats) => error || stats.hasErrors() ? reject(error || stats.toString({ all: false, errors: true })) : resolve()));

  let puppeteer;
  try { puppeteer = require('puppeteer'); } catch { puppeteer = require(path.join(root, '../backend/node_modules/puppeteer')); }
  const browser = await puppeteer.launch({ headless: true,
    ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}) });
  try {
    const page = await browser.newPage();
    const browserErrors = [];
    page.on('pageerror', error => browserErrors.push(error.message));
    await page.setRequestInterception(true);
    // Give Next Image an origin for relative icons without contacting any server.
    page.on('request', request => request.url() === 'http://estimate.test/'
      ? request.respond({ contentType: 'text/html', body: '<html><body><div id="app"></div><script>window.process={env:{}}</script></body></html>' })
      : request.abort());
    async function fresh() {
      await page.goto('http://estimate.test/');
      await page.addScriptTag({ path: path.join(temporary, 'bundle.js') });
      await page.waitForSelector('#customerPhone');
    }

    await fresh();
    await page.type('#customerFirstName', ' Casa de mamá / Kitchen W1');
    await page.waitForFunction(() => window.saveState === 'saved');
    const recorded = await page.evaluate(() => ({ name: document.getElementById('customerFirstName').value, saves: window.saves.length }));
    await page.evaluate(() => window.setEditorLocale('es'));
    await page.waitForFunction(() => document.querySelector('label[for="customerFirstName"]').textContent === 'Nombre');
    assert.equal(await page.$eval('#customerFirstName', el => el.value), recorded.name);
    await page.type('#customerEmail', 'invalid');
    await page.waitForFunction(() => document.body.innerText.includes('Escribe un correo electrónico válido.'));
    await page.evaluate(() => window.setEditorLocale('en'));
    await page.waitForFunction(() => document.body.innerText.includes('Invalid email format'));
    assert.equal(await page.$eval('#customerFirstName', el => el.value), recorded.name);
    assert.equal(await page.$eval('#customerEmail', el => el.value), 'invalid');
    assert.equal(await page.evaluate(() => window.saves.length), recorded.saves);
    console.log('PASS changing language updates labels and errors, preserving entered customer data');

    await fresh();
    await page.type('#customerPhone', '7864536053');
    await page.waitForFunction(() => window.saveState === 'saved');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'customerPhone');
    assert.equal(await page.evaluate(() => window.saves.at(-1).customerPhone), '+17864536053');
    console.log('PASS focused phone saves without Exit or blur');

    await fresh();
    await page.type('#customerPhone', '7864536053');
    await page.evaluate(() => { document.getElementById('outside').focus(); window.unmountEditor(); });
    await page.waitForFunction(() => window.saves.length === 1);
    assert.equal(await page.evaluate(() => window.saves[0].customerPhone), '+17864536053');
    console.log('PASS blur followed by immediate unmount retains the phone');

    await fresh();
    await page.type('#customerEmail', 'invalid');
    await page.type('#customerPhone', '7864536053');
    await page.waitForFunction(() => window.saveState === 'invalid');
    assert.equal(await page.evaluate(() => window.saves.length), 0);
    assert.ok(await page.evaluate(() => document.body.innerText.includes('Not saved. Check the highlighted fields.')));
    console.log('PASS invalid customer fields show that changes were not saved');

    await fresh();
    await page.evaluate(() => { window.mockMode = 'fail'; });
    await page.type('#customerPhone', '7864536053');
    await page.waitForFunction(() => window.saveState === 'error');
    assert.equal(await page.evaluate(() => window.saves.length), 0);
    assert.ok(await page.evaluate(() => document.body.innerText.includes('Could not save these changes.')));
    await page.evaluate(() => { window.mockMode = 'ok'; [...document.querySelectorAll('button')].find(button => button.textContent === 'Try again').click(); });
    await page.waitForFunction(() => window.saveState === 'saved');
    assert.equal(await page.evaluate(() => window.saves.at(-1).customerPhone), '+17864536053');
    console.log('PASS a failed save is visible and Retry persists the data');

    await fresh();
    await page.evaluate(() => { window.mockMode = 'hold'; });
    await page.type('#customerPhone', '7864536053');
    await page.waitForFunction(() => window.pending.length === 1);
    await page.$eval('#customerPhone', element => element.select());
    await page.keyboard.type('3055551234');
    await page.evaluate(() => window.pending.shift()());
    await page.waitForFunction(() => window.saves.length === 1);
    assert.equal(await page.evaluate(() => window.saveState), 'pending');
    await page.waitForFunction(() => window.pending.length === 1);
    await page.evaluate(() => window.pending.shift()());
    await page.waitForFunction(() => window.saveState === 'saved');
    assert.equal(await page.evaluate(() => window.saves.at(-1).customerPhone), '+13055551234');
    console.log('PASS an older response cannot mark newer edits as saved');

    await fresh();
    const tax = '#customerTaxRate';
    const selectTax = () => page.$eval(tax, field => field.select());
    await selectTax();
    await page.keyboard.type('7.14');
    assert.equal(await page.evaluate(() => window.previewTax), '7.14');
    await page.waitForFunction(() => window.saveState === 'saved');
    assert.equal(await page.evaluate(() => window.saves[0].customerTaxPercent), '7.14');
    assert.equal(await page.evaluate(() => 'customerTaxRate' in window.saves[0]), false);
    await page.evaluate(() => { window.otherTax='6.25'; });
    await page.type('#customerFirstName','X');
    await page.waitForFunction(() => window.saves.length === 2 && window.saveState === 'saved');
    assert.equal(await page.evaluate(() => 'customerTaxPercent' in window.saves[1]), false);
    assert.equal(await page.$eval(tax, field => field.value), '6.25');
    assert.equal(await page.evaluate(() => window.previewTax), undefined);
    await selectTax();
    await page.keyboard.type('2.675');
    await page.waitForFunction(() => window.saves.length === 3 && window.saveState === 'saved');
    assert.equal(await page.evaluate(() => window.saves[2].customerTaxPercent), '2.675');
    assert.equal(await page.$eval(tax, field => field.value), '2.68');
    await selectTax();
    await page.keyboard.press('Backspace');
    await page.click('#outside');
    await page.waitForFunction(() => window.saves.length === 4 && window.saveState === 'saved');
    assert.equal(await page.evaluate(() => window.saves[3].customerTaxPercent), '0');
    console.log('PASS preview and autosave send the exact tax, respect server rounding, other edits and explicit zero');

    await fresh();
    await page.evaluate(() => { window.mockMode = 'hold'; });
    await selectTax();
    await page.keyboard.type('2.675');
    await page.waitForFunction(() => window.pending.length === 1);
    await selectTax();
    await page.keyboard.type('7.14');
    await page.evaluate(() => { window.mockMode = 'ok'; window.pending.shift()(); });
    await page.waitForFunction(() => window.saves.length === 2 && window.saveState === 'saved');
    assert.equal(await page.$eval(tax, field => field.value), '7.14');
    assert.equal(await page.evaluate(() => window.saves[1].customerTaxPercent), '7.14');
    console.log('PASS a late tax response cannot overwrite a new percentage');
    assert.deepEqual(browserErrors, []);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
