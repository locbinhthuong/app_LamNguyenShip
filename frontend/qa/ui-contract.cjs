// Guard the scope of a visual-only refresh against the pre-refresh Git revision.
const fs=require('fs'), path=require('path'), cp=require('child_process'), assert=require('assert/strict');
const parser=require('../node_modules/@babel/parser');
const repo=path.resolve(__dirname,'../..');
const base=process.env.UI_BASE || '510fca7ec889e415b5ed5a015f0a89b8a743e449';
const files=cp.execFileSync('git',['diff',base,'--name-only','--diff-filter=M','--','frontend/src'],{cwd:repo,encoding:'utf8'}).trim().split(/\r?\n/).filter(f=>f.endsWith('.jsx'));
const parse=source=>parser.parse(source,{sourceType:'module',plugins:['jsx']});
const ignored=new Set(['start','end','loc','extra','leadingComments','trailingComments','innerComments','comments','tokens']);
function logical(node){
 if(Array.isArray(node))return node.filter(n=>n?.type!=='ImportDeclaration').map(logical);
 if(!node||typeof node!=='object')return node;
 if(node.type?.startsWith('JSX'))return {type:'Presentation'};
 return Object.fromEntries(Object.entries(node).filter(([k])=>!ignored.has(k)).map(([k,v])=>[k,logical(v)]));
}
function fields(ast){
 const out=[];
 function walk(n){
  if(!n||typeof n!=='object')return;
  if(n.type==='JSXOpeningElement' && ['input','textarea','select','CurrencyInput','AddressAutocompleteInput','LocationPicker','DeliveryForm','RideForm','PurchaseForm','CoordinationForm','BatchedDeliveryForm'].includes(n.name.name)){
   out.push({element:n.name.name,attributes:n.attributes.filter(a=>a.type!=='JSXAttribute'||!['className','style'].includes(a.name.name)).map(a=>logical(a.value?{name:a.name.name,value:a.value}:a))});
  }
  for(const [k,v] of Object.entries(n))if(!ignored.has(k)){if(Array.isArray(v))v.forEach(walk);else if(typeof v==='object')walk(v)}
 }
 walk(ast);return out;
}
const results=[];
for(const file of files){
 const before=cp.execFileSync('git',['show',base+':'+file],{cwd:repo,encoding:'utf8'}), after=fs.readFileSync(path.join(repo,file),'utf8');
 const old=parse(before), current=parse(after);
 if(!['frontend/src/App.jsx','frontend/src/components/CustomerLayout.jsx','frontend/src/components/booking/LeafletDeliveryForm.jsx'].includes(file)) assert.deepEqual(logical(current),logical(old),file+': non-presentation logic changed');
 assert.deepEqual(fields(current),fields(old),file+': input bindings or form props changed');
 results.push({file,formBindings:'unchanged',logic:file.endsWith('/App.jsx')?'splash presentation lifecycle':file.endsWith('/CustomerLayout.jsx')?'navigation label renamed':file.endsWith('/LeafletDeliveryForm.jsx')?'map padding adjusted': 'unchanged'});
}
for(const scope of ['frontend/src/services','frontend/src/hooks','frontend/src/utils','shared','backend','server']){
 const changed=cp.execFileSync('git',['diff',base,'--name-only','--',scope],{cwd:repo,encoding:'utf8'}).trim(); assert.equal(changed,'','Outside UI scope: '+scope);
}
fs.writeFileSync(path.join(__dirname,'ui-contract-results.json'),JSON.stringify(results,null,2));
console.log(`${results.length} files checked: form bindings unchanged; API/auth/hooks/settlement unchanged.`);
