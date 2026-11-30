import {buildFinancialMonthLedger} from './financial-ledger.js?v=2.9.47';

const shortMonth=new Intl.DateTimeFormat('pt-BR',{month:'short'});
const axisMoney=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0,minimumFractionDigits:0});
const exactMoney=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const abbrev=date=>shortMonth.format(date).replace('.','');

function rangeLabel(first,last){
  const end=abbrev(last)+'/'+last.getFullYear();
  if(first.getTime()===last.getTime())return end;
  return abbrev(first)+(first.getFullYear()===last.getFullYear()?'':'/'+first.getFullYear())+'–'+end;
}

// Bucket by the same date fields used by the ledger to avoid scanning all records for each month.
export function homeTrendMonths(state,keys,today){
  const buckets=new Map();
  let earliest='';
  function collect(row,date,field){
    const key=String(date||'').slice(0,7)+'-01';
    if(!/^\d{4}-\d{2}-01$/.test(key))return;
    if(!earliest||key<earliest)earliest=key;
    if(key<keys[0]||key>keys[keys.length-1])return;
    if(!buckets.has(key))buckets.set(key,{transactions:[],installments:[]});
    buckets.get(key)[field].push(row);
  }
  for(const row of state.transactions)collect(row,row.occurred_on,'transactions');
  for(const row of state.installments){
    const purchase=row.ff2_card_purchases;
    if(!purchase?.cancelled_at && purchase?.record_kind!=='invoice_opening')collect(row,row.invoice_month,'installments');
  }
  return keys.map(key=>{
    const bucket=buckets.get(key);
    const ledger=bucket?buildFinancialMonthLedger({...bucket,monthKey:key,today}):null;
    return {date:new Date(key+'T12:00:00'),known:Boolean(earliest&&key>=earliest),income:ledger?.income??0,expense:ledger?.totalExpense??0};
  });
}

export function initHomeTrend(host,caption){
  let months=[],selected=-1,left=0,right=0;
  const svg=host.querySelector('svg'),readout=host.querySelector('output'),legend=host.querySelector('.analytics-chart-legend'),empty=host.querySelector('.empty-state');
  function draw(){
    const width=svg.clientWidth,height=svg.clientHeight;
    if(!width||!height||!months.length||svg.hasAttribute('hidden'))return;
    const values=months.flatMap(m=>[m.income,m.expense]);
    const low=Math.min(0,...values),high=Math.max(0,...values);
    const raw=Math.max(1,(high-low)/4),magnitude=10**Math.floor(Math.log10(raw));
    const step=Math.ceil(raw/magnitude)*magnitude,base=Math.floor(low/step)*step,ceil=Math.max(base+step,Math.ceil(high/step)*step);
    const ticks=Array.from({length:Math.round((ceil-base)/step)+1},(_,i)=>base+i*step);
    const labels=ticks.map(v=>axisMoney.format(v));
    left=Math.max(...labels.map(t=>t.length))*6.7+8;
    right=width-18;
    const floor=height-23,top=10;
    const x=i=>months.length===1?(left+right)/2:left+(right-left)*i/(months.length-1);
    const y=v=>floor-(v-base)/(ceil-base)*(floor-top);
    const grid=ticks.map((v,i)=>`<line class="chart-grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left-6}" y="${y(v)+4}" text-anchor="end">${labels[i]}</text>`).join('');
    const stride=Math.max(1,Math.ceil((months.length-1)*44/(right-left)));
    const dates=months.map((m,i)=>{
      const last=i===months.length-1;
      if(!last&&(i%stride!==0||right-x(i)<34))return '';
      return `<text x="${x(i)}" y="${height-4}" text-anchor="middle">${abbrev(m.date)}</text>`;
    }).join('');
    const series=['income','expense'].map((field,index)=>{
      const points=[],dots=[];
      months.forEach((m,i)=>{
        if(!m.known)return;
        points.push(x(i)+','+y(m[field]));
        if(months.length<=24||i===selected||i%stride===0||i===months.length-1)
          dots.push(`<circle class="chart-point series-${index}" cx="${x(i)}" cy="${y(m[field])}" r="${i===selected?4:2.7}"/>`);
      });
      return `<polyline class="chart-line series-${index}" points="${points.join(' ')}"/>${dots.join('')}`;
    }).join('');
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    svg.innerHTML=grid+dates+series;
  }
  function select(index){
    selected=Math.max(0,Math.min(months.length-1,index));
    const month=months[selected];
    const text=rangeLabel(month.date,month.date)+' · '+(month.known?
      'Receitas '+exactMoney.format(month.income)+' · Despesas '+exactMoney.format(month.expense):'Sem histórico registrado');
    readout.textContent=text;
    svg.setAttribute('aria-valuenow',String(selected+1));svg.setAttribute('aria-valuetext',text);
    draw();
  }
  svg.addEventListener('click',event=>{
    const px=event.clientX-svg.getBoundingClientRect().left;
    select(Math.round((px-left)/(right-left)*(months.length-1)));
  });
  svg.addEventListener('focus',()=>{if(selected<0&&months.length)select(months.length-1)});
  svg.addEventListener('keydown',event=>{
    const targets={Home:0,End:months.length-1,ArrowLeft:selected-1,ArrowRight:selected+1,ArrowDown:selected-1,ArrowUp:selected+1};
    if(!(event.key in targets))return;
    event.preventDefault();select(targets[event.key]);
  });
  new ResizeObserver(draw).observe(svg);
  return function render(next){
    months=next;selected=-1;readout.textContent='';
    const available=months.some(m=>m.income!==0||m.expense!==0);
    svg.toggleAttribute('hidden',!available);legend.hidden=!available;empty.hidden=available;
    caption.textContent=rangeLabel(months[0].date,months[months.length-1].date)+' · Por competência';
    svg.setAttribute('aria-valuemax',String(months.length));
    svg.setAttribute('aria-valuenow',String(months.length));
    svg.setAttribute('aria-valuetext',abbrev(months[months.length-1].date));
    draw();
  };
}
