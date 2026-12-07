import {assetTypes,canLink,units} from './investment-book.js?v=2.9.55';
import {localISO} from './finance.js?v=2.9.47';
import {setMoney} from './money-input.js?v=2.9.47';

const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const el=id=>document.getElementById(id);
const label=a=>a.name+' · '+a.symbol;
let catalog,loading;
async function getCatalog(){
  if(catalog)return catalog;
  loading??=fetch('./assets/investment-catalog.json?v=2.9.54').then(async r=>{
    if(!r.ok)throw Error();
    catalog=Object.entries(await r.json()).map(([key,[symbol,name,type]])=>({key,symbol,name,type}));
    return catalog;
  }).finally(()=>{loading=null;});
  return loading;
}

export function initInvestmentForm(getState){
  const search=el('investment-search'),selected=el('investment-selected'),options=el('investment-options');
  const owned=el('investment-owned'),link=el('investment-link'),manual=el('investment-manual');
  const form=el('transaction-form');
  let editing=null,existing=null,revision=0;
  function saved(){return selected.value?JSON.parse(selected.value):null;}
  function hideOptions(){revision++;options.hidden=true;}
  function pick(a){hideOptions();selected.value=JSON.stringify(a);search.value=label(a);manual.hidden=true;el('investment-unit').textContent=units[a.type];}
  function choice(text,handler){
    const button=document.createElement('button');button.type='button';button.textContent=text;
    button.addEventListener('click',handler);options.append(button);
  }
  async function suggest(){
    const token=++revision,query=norm(search.value),state=getState();
    let list=[];try{list=await getCatalog();}catch{/* Manual entry and saved holdings stay available offline. */}
    if(token!==revision||document.activeElement!==search)return;
    const portfolio=(state.investments||[]).map(r=>({key:r.asset_key,symbol:r.symbol,name:r.asset_name,type:r.asset_type}));
    const matches=new Map();
    function add(a){if(!matches.has(a.key))matches.set(a.key,a);}
    const symbol=query.toUpperCase(),base=/^[A-Z0-9]{4}\d{1,2}F$/.test(symbol)?symbol.slice(0,-1):symbol;
    const exact=a=>a.symbol===symbol||a.key==='b3:'+base;
    const partial=a=>norm(label(a)).includes(query);
    const assets=[...portfolio,...list];
    assets.filter(exact).forEach(add);
    for(const a of assets){if(matches.size>=8)break;if(partial(a))add(a);}
    options.replaceChildren();options.hidden=false;
    for(const a of [...matches.values()].slice(0,8))choice(label(a)+' · '+assetTypes[a.type],()=>pick(a));
    choice('Cadastrar ativo manualmente',()=>{hideOptions();selected.value='';manual.hidden=false;el('investment-name').value=search.value;el('investment-name').focus();});
  }
  search.addEventListener('input',()=>{selected.value='';manual.hidden=true;el('investment-unit').textContent='unidades';void suggest();});
  search.addEventListener('focus',()=>{if(!saved())void suggest();else search.select();});
  search.addEventListener('click',()=>{if(saved()){search.select();void suggest();}});
  search.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&!options.hidden){e.preventDefault();options.querySelector('button')?.focus();}});
  options.addEventListener('keydown',e=>{if(e.key==='Escape'){hideOptions();search.focus();}});
  form.addEventListener('focusout',e=>{if(!options.contains(e.relatedTarget)&&e.relatedTarget!==search)hideOptions();});
  el('investment-type').addEventListener('change',()=>{el('investment-unit').textContent=units[el('investment-type').value];});
  function sync(){
    const active=el('transaction-direction').value==='-1'&&el('transaction-nature').value==='investment';
    el('investment-fields').hidden=!active;
    const historical=active&&owned.checked;
    el('investment-origin').hidden=!historical;
    el('transaction-recurring').disabled=historical||!!editing||!!existing;
    if(historical){el('transaction-recurring').checked=false;el('recurring-count-wrap').classList.add('hidden');}
    const original=historical&&link.value?getState().transactions.find(t=>t.id===link.value):null;
    for(const id of ['transaction-date','transaction-amount','transaction-category','transaction-description'])el(id).disabled=!!original;
    if(original){
      el('transaction-date').value=original.occurred_on;
      el('transaction-date').dispatchEvent(new Event('input'));
      setMoney('transaction-amount',original.amount);el('transaction-description').value=original.description;
      const cats=el('transaction-category');
      if(![...cats.options].some(o=>o.value===original.category))cats.add(new Option(original.category,original.category));
      cats.value=original.category;
    }
  }
  owned.addEventListener('change',sync);link.addEventListener('change',sync);
  el('transaction-nature').addEventListener('change',()=>{
    if(el('transaction-nature').value!=='investment'||editing||existing)return;
    const category=el('transaction-category');
    const suggested=[...category.options].find(o=>/^investimentos?$/.test(norm(o.value)));
    if(suggested)category.value=suggested.value;
  });
  function prepare(entry=null,old=null){
    editing=entry;existing=old;hideOptions();manual.hidden=true;selected.value='';search.value='';
    el('investment-unit').textContent='unidades';
    const lock=Boolean(entry);form.dataset.lockInvestment=String(lock);el('transaction-nature').disabled=lock;
    form.querySelectorAll('[data-entry-type]').forEach(r=>{if(lock)r.disabled=r.value!=='-1';});
    const investmentOption=el('transaction-nature').querySelector('[value=investment]');
    if(old&&!entry&&!canLink(old))investmentOption.disabled=true;
    owned.disabled=Boolean(entry||old);owned.checked=entry?entry.mode!=='purchase':!!old;
    const eligible=getState().transactions.filter(t=>canLink(t)||t.id===entry?.transaction_id);
    link.replaceChildren(new Option('Posição antiga sem lançamento',''));
    for(const t of eligible)link.add(new Option(t.occurred_on.split('-').reverse().join('/')+' · '+t.description+' · '+Number(t.amount).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),t.id));
    link.value=entry?.transaction_id||old?.id||'';link.disabled=Boolean(entry||old);
    if(entry){pick({key:entry.asset_key,symbol:entry.symbol,name:entry.asset_name,type:entry.asset_type});el('investment-quantity').value=String(entry.quantity).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'').replace('.',',');}
    sync();
  }
  function read(){
    let asset=saved();
    if(!manual.hidden){
      const name=el('investment-name').value.trim(),symbol=el('investment-symbol').value.trim().toUpperCase(),type=el('investment-type').value;
      if(!name||!symbol)throw Error('Informe o nome e a sigla do ativo.');
      const canonical=type==='stock'||type==='fii'?'b3:'+symbol.replace(/^([A-Z0-9]{4}\d{1,2})F$/,'$1'):'manual:'+type+':'+norm(symbol)+':'+norm(name);
      asset={key:canonical,name,symbol:canonical.startsWith('b3:')?canonical.slice(3):symbol,type};
    }
    if(!asset)throw Error('Escolha um ativo na busca ou cadastre-o manualmente.');
    const quantity=el('investment-quantity').value.trim().replace(',','.');
    if(!/^\d{1,18}(\.\d{1,18})?$/.test(quantity)||Number(quantity)<=0||(['stock','fii'].includes(asset.type)&&/[1-9]/.test(quantity.split('.')[1]||'')))throw Error('Informe uma quantidade válida. Ações e cotas usam unidades inteiras.');
    if(existing&&!editing&&!canLink(existing))throw Error('Somente um aporte sem vínculo com meta pode ser associado ao ativo.');
    const mode=owned.checked?(link.value?'linked':'opening'):'purchase';
    if(existing&&!editing&&link.value!==existing.id)throw Error('Vincule o aporte original ou abra um novo lançamento.');
    if(mode==='opening'&&el('transaction-date').value>localISO())throw Error('Uma posição já existente precisa ter data de hoje ou anterior.');
    return {asset,quantity,mode,transaction_id:mode==='linked'?link.value:null};
  }
  return {prepare,sync,read};
}
