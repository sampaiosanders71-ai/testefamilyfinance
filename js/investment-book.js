import {supabase} from './supabase.js?v=2.9.47';
import {getCurrentUser} from './database.js?v=2.9.47';
import {insertOnce,operationIds} from './request-operation.js?v=2.9.47';
import {addMonthsClamped} from './finance.js?v=2.9.47';

const table='ff2_test_investment_entries';
export const assetTypes={stock:'Ação',fii:'Fundo imobiliário',crypto:'Cripto',other:'Outro'};
export const units={stock:'ações',fii:'cotas',crypto:'unidades',other:'unidades'};
export function canLink(t){
  return t.direction===-1 && t.financial_nature==='allocation' && !t.goal_id &&
    t.reserve_reconciliation!=='included' && !t.investment;
}
export async function loadInvestments(){
  const {id}=await getCurrentUser(),rows=[];
  for(let offset=0;;offset+=500){
    const {data,error}=await supabase.from(table).select('*,quantity_text:quantity::text').eq('user_id',id)
      .order('id').range(offset,offset+499);
    if(error)throw error;
    rows.push(...data.map(row=>({...row,quantity:row.quantity_text??row.quantity})));
    if(data.length<500)return rows;
  }
}
export function investmentTransaction(entry){
  if(entry.mode==='sale')return {...entry,type:'income',direction:1,financial_nature:'transfer',affects_month_result:false,source:'manual',investment:entry};
  return {...entry,type:'expense',direction:-1,financial_nature:'allocation',affects_month_result:true,
    source:'manual',reserve_reconciliation:'separate',investment:entry};
}
// An opening position exists only in the portfolio. A link enriches one existing cash posting.
export function mergeInvestmentBook(transactions,entries){
  const byId=new Map(transactions.map(t=>[t.id,t])),investments=[];
  for(const row of entries){
    if(row.mode==='linked'){
      const t=byId.get(row.transaction_id);
      if(!t||!canLink(t)){
        if(row.basis_locked)investments.push({...row,mode:'opening'});
        continue;
      }
      const effective={...row,amount:t.amount,description:t.description,occurred_on:t.occurred_on,category:t.category};
      byId.set(t.id,{...t,reserve_reconciliation:'separate',investment:effective});
      investments.push(row.basis_locked?{...row,cashBasis:t.amount}:effective);
    }else{
      investments.push(row);
      if(row.mode==='purchase'||row.mode==='sale')byId.set(row.id,investmentTransaction(row));
    }
  }
  return {transactions:[...byId.values()],investments};
}
export function unitParts(value){
  const [whole,fraction='']=String(value).split('.');
  return BigInt(whole+fraction.padEnd(18,'0'));
}
export function unitText(parts){
  const digits=String(parts).padStart(19,'0');
  return digits.slice(0,-18)+'.'+digits.slice(-18);
}
export function quoteSale(group,quantity,netCents){
  const total=unitParts(group.units),sold=unitParts(quantity);
  if(sold<=0n||sold>total)throw Error('A quantidade vendida deve estar dentro da posição disponível.');
  const cost=Number((2n*BigInt(group.cents)*sold+total)/(2n*total));
  return {cost,result:netCents-cost,remaining:unitText(total-sold)};
}
export function holdingGroups(entries=[],today){
  const groups=new Map();let openingCents=0;
  for(const e of entries){
    if(e.occurred_on>today)continue;
    if(!groups.has(e.asset_key))groups.set(e.asset_key,{...e,cents:0,unitParts:0n,entries:[]});
    const g=groups.get(e.asset_key),cents=Math.round(Number(e.amount)*100);
    if(e.mode==='sale'){
      const cost=Math.round(Number(e.sale_cost)*100);
      g.cents-=cost;g.unitParts-=unitParts(e.quantity);openingCents-=cost;
    }else{
      g.cents+=cents;g.unitParts+=unitParts(e.quantity);
      if(e.mode==='opening')openingCents+=cents;
      if(e.cashBasis!=null)openingCents+=cents-Math.round(Number(e.cashBasis)*100);
    }
    g.entries.push(e);
  }
  for(const g of groups.values()){
    g.units=unitText(g.unitParts);
    delete g.unitParts;
  }
  return {groups:[...groups.values()],opening:openingCents/100};
}
export const formatUnits=value=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:18}).format(value);

export async function saveInvestment(input,editId){
  const {id:user_id}=await getCurrentUser();
  const {asset,quantity,mode,transaction_id}=input.investment;
  const count=!editId&&mode==='purchase'&&input.recurring?Math.min(60,Math.max(2,input.recurringCount||12)):1;
  const ids=operationIds(input,count);
  const base={user_id,asset_key:asset.key,symbol:asset.symbol,asset_name:asset.name,asset_type:asset.type,
    quantity,mode,transaction_id,amount:input.amount,category:input.category,description:input.description.trim(),
    notes:input.notes?.trim()||null,occurred_on:input.date};
  if(editId){
    const {error}=await supabase.from(table).update(base).eq('user_id',user_id).eq('id',editId).select('id').single();
    if(error)throw error;
  }else{
    const rows=ids.map((id,i)=>({...base,id,occurred_on:addMonthsClamped(input.date,i),recurring_group_id:count>1?ids[0]:null}));
    await insertOnce(supabase,table,rows,user_id,'id');
  }
}
export async function removeInvestment(row,series=false){
  const user=await getCurrentUser();
  const group=series&&row.recurring_group_id;
  const {error}=await supabase.from(table).delete().eq('user_id',user.id).eq(group?'recurring_group_id':'id',group||row.id);
  if(error)throw error;
}

export async function saveSale(input,editId){
  const {id:user_id}=await getCurrentUser();
  const row={...input.row,user_id};
  if(editId){
    const {error}=await supabase.from(table).update(row).eq('user_id',user_id).eq('mode','sale').eq('id',editId).select('id').single();
    if(error)throw error;
  }else{
    await insertOnce(supabase,table,[{...row,id:operationIds(input)[0]}],user_id,'id');
  }
}
