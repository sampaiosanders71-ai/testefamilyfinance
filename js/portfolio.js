import {holdingGroups,formatUnits,unitParts,units} from './investment-book.js?v=2.9.55';
import {saleOutcome,salePercent} from './investment-sale.js?v=2.9.55';
import {escapeHTML,formatBRL,formatDate,openDialog} from './ui.js?v=2.9.47';
import {localISO} from './finance.js?v=2.9.47';

const el=id=>document.getElementById(id);
const icon=id=>'<svg class="ui-icon" aria-hidden="true"><use href="#i-'+id+'"></use></svg>';
const sign=value=>value<0?'loss':value>0?'gain':'even';
const metric=(label,value)=>'<div><dt>'+label+'</dt><dd>'+escapeHTML(value)+'</dd></div>';

function realized(group){
  let cost=0,net=0;
  for(const row of group.entries){
    if(row.mode!=='sale')continue;
    cost+=Math.round(Number(row.sale_cost)*100);
    net+=Math.round(Number(row.amount)*100);
  }
  return {cost,net,result:net-cost};
}
function assetCard(g,closed){
  const badge=g.asset_key==='cg:bitcoin'?'₿':icon(g.asset_type==='fii'?'house':g.asset_type==='crypto'?'wallet':'analytics');
  let details;
  if(closed){
    const {cost,net,result}=realized(g);
    details='<div class="portfolio-result"><small>Resultado realizado</small><div data-sign="'+sign(result)+'"><b>'+saleOutcome(result)+'</b><b>'+salePercent(result,cost)+'</b></div></div>'+
      '<dl>'+metric('Custo vendido',formatBRL(cost/100))+metric('Líquido recebido',formatBRL(net/100))+'</dl>';
  }else{
    const avg=g.cents/100/Number(g.units);
    const price=avg>0&&avg<0.01?avg.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumSignificantDigits:4}):formatBRL(avg);
    details='<dl>'+metric('Quantidade',formatUnits(g.units)+' '+units[g.asset_type])+metric('Custo médio',price)+metric('Custo da posição',formatBRL(g.cents/100))+'</dl>';
  }
  return '<article class="portfolio-asset"><header><span class="portfolio-icon" aria-hidden="true">'+badge+'</span><div><h5>'+escapeHTML(g.asset_name)+'</h5><small>'+escapeHTML(g.symbol)+'</small></div></header>'+details+
    '<button type="button" class="portfolio-history" data-portfolio-asset="'+escapeHTML(g.asset_key)+'" aria-label="Compras e vendas de '+escapeHTML(g.asset_name)+'">Compras e vendas '+icon('chevron-right')+'</button></article>';
}
const ordered=(a,b)=>a.asset_name.localeCompare(b.asset_name,'pt-BR')||a.asset_key.localeCompare(b.asset_key);

export function initPortfolio(context,history,navigate){
  const dialog=el('reserve-dialog'),size=4;
  let tab='wallet',filter='open',page=1;
  function render(){
    const {state,position}=context();
    if(!position)return;
    const today=localISO(),book=holdingGroups(state.investments,today);
    const goals=tab==='goals',closed=filter==='closed',other=el('portfolio-reserves');
    el('portfolio-total').textContent=formatBRL(position.confirmedBalance+book.opening);
    const excluded=[];
    const pending=position.pending.length,archived=position.archivedWithFunds.length;
    if(pending)excluded.push(pending===1?'1 movimento pendente':pending+' movimentos pendentes');
    if(archived)excluded.push(archived===1?'1 meta arquivada com saldo':archived+' metas arquivadas com saldo');
    const notice=el('portfolio-exclusions');
    notice.hidden=excluded.length===0;
    notice.textContent=excluded.join(' e ')+' fora do total';
    el('portfolio-date').textContent='Até '+formatDate(today);
    dialog.querySelectorAll('[data-portfolio-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.portfolioTab===tab)));
    dialog.querySelectorAll('[data-portfolio-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.portfolioFilter===filter)));
    el('portfolio-filters').hidden=goals;
    const items=goals?position.accountedGoals:book.groups.filter(g=>(unitParts(g.units)===0n)===closed).sort(ordered);
    const pages=Math.max(1,Math.ceil(items.length/size));
    page=Math.min(pages,Math.max(1,page));
    const visible=items.slice((page-1)*size,page*size);
    const count=items.length;
    el('portfolio-section').textContent=goals?'Metas':closed?'Ativos encerrados':'Ativos em carteira';
    el('portfolio-count').textContent=count+' '+(goals?'meta':'ativo')+(count===1?'':'s');
    el('portfolio-list').innerHTML=visible.map(item=>goals?
      '<button class="portfolio-goal" type="button" data-portfolio-goal="'+escapeHTML(item.goal.id)+'"><span>'+escapeHTML(item.goal.name)+'</span><strong>'+formatBRL(item.progress.saved)+'</strong>'+icon('chevron-right')+'</button>':
      assetCard(item,closed)).join('')||'<p class="portfolio-empty">'+(goals?'Nenhuma meta ativa.':closed?'Nenhuma posição encerrada.':'Nenhum ativo em carteira.')+'</p>';
    const reserves=position.independent.filter(row=>!row.investment).reduce((sum,row)=>sum+(row.financial_nature==='allocation'?1:-1)*Math.round(Number(row.amount)*100),0);
    other.hidden=!goals||reserves===0;
    other.textContent='Reservas sem ativo vinculado · '+formatBRL(reserves/100);
    el('portfolio-pages').hidden=pages===1;
    el('portfolio-page').textContent=page+' de '+pages;
    dialog.querySelector('[data-portfolio-step="-1"]').disabled=page===1;
    dialog.querySelector('[data-portfolio-step="1"]').disabled=page===pages;
    const total=goals?Math.round(position.goalBalance*100):items.reduce((sum,g)=>sum+(closed?realized(g).result:g.cents),0);
    el('portfolio-footer-label').textContent=goals?'Total em metas':closed?'Resultado dos encerrados':'Total em carteira';
    const value=el('portfolio-footer-value');value.textContent=formatBRL(total/100);value.dataset.sign=!goals&&closed?sign(total):'';
  }
  el('reserve-kpi-card').addEventListener('click',()=>{
    tab='wallet';filter='open';page=1;render();openDialog('reserve-dialog');dialog.querySelector('.portfolio-scroll').scrollTop=0;
  });
  dialog.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b)return;
    if(b.dataset.portfolioAsset){history(b.dataset.portfolioAsset);return;}
    if(b.dataset.portfolioGoal){navigate({kind:'goal',id:b.dataset.portfolioGoal});return;}
    if(b.dataset.portfolioTab){tab=b.dataset.portfolioTab;page=1;}
    else if(b.dataset.portfolioFilter){filter=b.dataset.portfolioFilter;page=1;}
    else if(b.dataset.portfolioStep)page+=Number(b.dataset.portfolioStep);
    else return;
    render();dialog.querySelector('.portfolio-scroll').scrollTop=0;
  });
  return {refresh(){if(dialog.open)render();}};
}
