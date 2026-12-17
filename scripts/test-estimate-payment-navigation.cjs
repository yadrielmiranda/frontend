// Real checkout recovery components with synthetic routing and APIs; no network.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const jsx = (type, props) => ({type, props});
const all = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(all) : [node, ...all(node.props?.children)];
const text = node => node == null ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
global.fetch = () => {throw new Error('Network forbidden');};
global.window = {location: {href: ''}};
function fixture(isPublic, type, {orderId = null, agreementId, role = 'dealer', conflict, acceptDeposit = true} = {}) {
  const calls = [], paths = [], params = new URLSearchParams({estimateId:'94',token:'v2_fixture',type,sequence:'1'});
  if (agreementId) params.set('agreementId',agreementId);
  const mocks = {
    react: {useMemo: fn => fn(),useState: v => [typeof v === 'boolean' ? acceptDeposit : v,()=>{}]}, 'react/jsx-runtime': {jsx,jsxs:jsx},
    'next/navigation': {useSearchParams:()=>params,useRouter:()=>({push:p=>paths.push(p),replace:p=>paths.push(p)})},
    sonner:{toast:{error:e=>{throw new Error(e)},success:()=>{}}}, '@/components/ui/button':{Button:'Button'},
    '@/components/ui/checkbox':{Checkbox:'Checkbox'},
    '@/app/api/_base':{isApiError:e=>Boolean(e?.data?.code)},
    '@/contexts/AuthContext':{useAuth:()=>({user:{id:7,role:{name:role}},isLoading:false})},
    '@/app/api/estimates.api':{getEstimate:async id=>{calls.push(['read',id]);return {order:orderId?{id:orderId}:null}}},
    '@/app/api/installations.api':{getEstimateInstallation:async()=>{throw new Error('Unexpected installation read')}},
    '@/app/api/payments.api':{
      createCheckoutSession:async(...args)=>{calls.push(['checkout',...args]);if(conflict)throw {data:{code:conflict}};return {url:'qa-checkout'}},
      createPublicCheckoutSession:async(...args)=>{calls.push(['publicCheckout',...args]);if(conflict)throw {data:{code:conflict}};return {url:'qa-checkout'}},
      cancelCheckoutSession:async()=>{throw new Error('Unexpected cancellation')},
      cancelPublicCheckoutSession:async()=>{throw new Error('Unexpected cancellation')},
    },
  };
  const filename=path.resolve(__dirname,'../src/app',isPublic?'public/checkout/cancel/public-checkout-cancel-content.tsx':'checkout/cancel/checkout-cancel-content.tsx');
  const output=ts.transpileModule(fs.readFileSync(filename,'utf8'),{fileName:filename,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText;
  const exported={};new Function('require','exports',output)(id=>{assert.ok(id in mocks,id);return mocks[id]},exported);
  const tree=exported.default(), button=all(tree).find(node=>node.type==='Button'&&!text(node).includes('Cancel'));
  return {calls,paths,button,tree};
}
(async()=>{
 let count=0;
 for(const role of ['client','dealer','admin'])for(const type of ['MATERIAL','PERMIT','INSTALLATION_DEPOSIT','DELIVERY','EXTRA']){
  const f=fixture(false,type,{role});assert.equal(f.button.props.disabled,false);await f.button.props.onClick();
  if(role==='client'&&type==='MATERIAL'){assert.deepEqual(f.paths,['/estimates/94/edit']);assert.deepEqual(f.calls,[])}
  else{assert.deepEqual(f.paths,[]);assert.deepEqual(f.calls,[['checkout',94,type,1,type==='INSTALLATION_DEPOSIT'?true:undefined]])}count++;
 }
 const deposit=fixture(false,'INSTALLATION_DEPOSIT',{acceptDeposit:false});assert.equal(deposit.button.props.disabled,true);
 assert.equal(all(deposit.tree).find(n=>n.type==='Checkbox').props.checked,false);count++;
 for(const orderId of [null,8]){
  const f=fixture(false,'INSTALLMENT',{orderId});await f.button.props.onClick();
  assert.deepEqual(f.paths,[orderId?'/orders/8':'/estimates/94/edit#estimate-payment']);assert.deepEqual(f.calls,[['read',94]]);count++;
 }
 for(const type of ['MATERIAL','INSTALLMENT','INSTALLATION_DEPOSIT','DELIVERY'])for(const agreementId of [undefined,'agreement/1']){
  const f=fixture(true,type,{agreementId});await f.button.props.onClick();
  if(type==='INSTALLMENT'){
   assert.deepEqual(f.paths,[agreementId?'/public/estimates/v2_fixture/agreements/agreement%2F1':'/public/payments/v2_fixture']);assert.deepEqual(f.calls,[]);
  }else{assert.deepEqual(f.paths,[]);assert.deepEqual(f.calls,[['publicCheckout','v2_fixture',undefined,agreementId]])}count++;
 }
 const stale=fixture(false,'MATERIAL',{conflict:'ESTIMATE_EXPIRED'});await stale.button.props.onClick();assert.deepEqual(stale.paths,['/estimates']);
 const stalePublic=fixture(true,'MATERIAL',{conflict:'ESTIMATE_EXPIRED'});await stalePublic.button.props.onClick();assert.deepEqual(stalePublic.paths,['/public/payments/v2_fixture']);count+=2;
 for(const conflict of ['FULFILLMENT_REQUIRED','FULFILLMENT_CHANGED']){
  const privateCase=fixture(false,'MATERIAL',{conflict});await privateCase.button.props.onClick();assert.deepEqual(privateCase.paths,['/estimates/94/edit#estimate-fulfillment']);
  const publicCase=fixture(true,'MATERIAL',{conflict,agreementId:'agreement/1'});await publicCase.button.props.onClick();
  assert.deepEqual(publicCase.paths,['/public/estimates/v2_fixture/agreements/agreement%2F1']);count+=2;
 }
 console.log(`${count}/${count} checkout recovery routes passed: prior resume behavior, deposit consent, order routing, and fulfillment conflict review.`);
})().catch(e=>{console.error(e);process.exitCode=1});
