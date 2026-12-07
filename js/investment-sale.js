import {holdingGroups,formatUnits,units,unitParts,quoteSale} from './investment-book.js?v=2.9.55';
import {localISO} from './finance.js?v=2.9.47';
import {moneyValue,setMoney} from './money-input.js?v=2.9.47';
import {formatBRL} from './ui.js?v=2.9.47';

const el=id=>document.getElementById(id);
export function saleOutcome(result){
  if(!result)return 'Sem ganho ou perda';
  return (result>0?'Lucro de ':'Prejuízo de ')+formatBRL(Math.abs(result)/100);
}
export function salePercent(result,cost){
  if(!cost)return '';
  return (result/cost).toLocaleString('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'});
}
export function initSaleForm(getEntries){
  const form=el('transaction-form'),asset=el('sale-asset'),date=el('transaction-date'),net=el('sale-net');
  const desc=el('transaction-description'),category=el('transaction-category'),normalAmount=el('transaction-amount');
  const radios=form.querySelectorAll('[name=sale-mode]');
  let active=false,editing=null,groups=[],prior=null;
  function selected(){return groups.find(g=>g.asset_key===asset.value);}
  function read(){
    const group=selected();
    if(!date.value||date.value>localISO())throw Error('Informe uma data de venda até hoje.');
    if(!group)throw Error('Escolha um ativo com posição disponível na data da venda.');
    const all=el('sale-all').checked;
    const quantity=all?group.units:el('sale-quantity').value.trim().replace(',','.');
    if(!/^\d{1,18}(\.\d{1,18})?$/.test(quantity)||(['stock','fii'].includes(group.asset_type)&&/[1-9]/.test(quantity.split('.')[1]||'')))throw Error('Informe uma quantidade válida para o ativo.');
    if(!net.value)throw Error('Informe quanto você recebeu pela venda.');
    const amount=moneyValue(net),cents=Math.round(amount*100);
    if(!Number.isSafeInteger(cents)||cents<0)throw Error('Confira o valor recebido.');
    const quote=quoteSale(group,quantity,cents);
    return {quote,row:{mode:'sale',asset_key:group.asset_key,asset_name:group.asset_name,symbol:group.symbol,asset_type:group.asset_type,
      quantity,amount,sale_all:all,sale_cost:quote.cost/100,occurred_on:date.value,category:'Investimentos',
      description:('Venda de '+group.asset_name).slice(0,120),notes:el('transaction-notes').value.trim()||null}};
  }
  function preview(){
    if(!active)return;
    const g=selected();
    desc.value=g?('Venda de '+g.asset_name).slice(0,120):'';
    el('sale-available').textContent=g?'Disponível: '+formatUnits(g.units)+' '+units[g.asset_type]:'Nenhuma posição disponível nesta data.';
    el('sale-quantity-wrap').hidden=el('sale-all').checked;
    const panel=el('sale-result');panel.hidden=true;
    try{
      const {quote}=read();panel.hidden=false;
      panel.dataset.sign=quote.result<0?'loss':quote.result>0?'gain':'even';
      el('sale-outcome').textContent=saleOutcome(quote.result);el('sale-percent').textContent=salePercent(quote.result,quote.cost);
      el('sale-cost').textContent=formatBRL(quote.cost/100);
      el('sale-remaining').textContent=unitParts(quote.remaining)===0n?'Zerada':formatUnits(quote.remaining)+' '+units[g.asset_type];
    }catch{/* Incomplete inputs have no result yet. Submit reports the specific field to fix. */}
  }
  function populate(){
    if(!active)return;
    const previous=asset.value;
    const entries=getEntries().filter(e=>!editing||e.id!==editing.id&&
      (e.occurred_on!==date.value||e.created_at<editing.created_at||e.created_at===editing.created_at&&e.id<editing.id));
    groups=holdingGroups(entries,date.value).groups.filter(g=>unitParts(g.units)>0n);
    asset.replaceChildren(new Option('Selecione o ativo',''),...groups.map(g=>new Option(g.asset_name+' · '+g.symbol,g.asset_key)));
    asset.value=groups.some(g=>g.asset_key===previous)?previous:groups.length===1?groups[0].asset_key:'';
    preview();
  }
  function sync(){
    const next=el('transaction-direction').value==='1'&&el('transaction-nature').value==='sale';
    if(next===active){if(active){normalAmount.disabled=true;category.disabled=true;}return;}
    active=next;form.dataset.sale=String(next);
    el('sale-fields').hidden=!next;net.disabled=!next;
    normalAmount.closest('.entry-field-amount').hidden=next;normalAmount.disabled=next;
    desc.readOnly=next;el('recurring-fields').hidden=next;
    form.querySelector('label[for=transaction-date]').textContent=next?'Data da venda':'Data';
    el('transaction-save-btn').textContent=next?'Confirmar venda':'Salvar';
    if(next){
      prior={description:desc.value,category:category.value};
      if(![...category.options].some(o=>o.value==='Investimentos')){const o=new Option('Investimentos','Investimentos');o.dataset.sale='true';category.add(o);}
      category.value='Investimentos';category.disabled=true;
      el('transaction-recurring').checked=false;el('recurring-count-wrap').classList.add('hidden');
      populate();
    }else{
      category.querySelector('option[data-sale]')?.remove();category.disabled=!category.options.length;
      if([...category.options].some(o=>o.value===prior?.category))category.value=prior.category;
      desc.value=prior?.description||'';el('sale-result').hidden=true;editing=null;
    }
  }
  function reset(){
    if(active){el('transaction-nature').value='income';sync();}
    editing=null;el('sale-all').checked=true;el('sale-quantity').value='';setMoney(net,'');asset.replaceChildren();
  }
  function edit(e){
    editing=e;date.value=e.occurred_on;date.dispatchEvent(new Event('input'));
    populate();asset.value=e.asset_key;
    radios[e.sale_all?0:1].checked=true;el('sale-quantity').value=String(e.quantity).replace('.',',');
    setMoney(net,e.amount);el('transaction-notes').value=e.notes||'';preview();
  }
  asset.addEventListener('change',preview);radios.forEach(r=>r.addEventListener('change',preview));
  el('sale-quantity').addEventListener('input',preview);net.addEventListener('input',preview);
  date.addEventListener('input',populate);date.addEventListener('change',populate);
  return {sync,reset,read,edit};
}
