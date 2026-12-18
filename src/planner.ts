import { Data, Entry, Tx, financialState, day, iso, shift, sum } from "./model";

export type Period = "week" | "biweek" | "half" | "month" | "twoMonths" | "year";
export type DateRange = {start:string; end:string};
export const periodModes: Period[] = ["week","biweek","half","month","twoMonths","year"];
const monthStart = (d:Date, inc=0) => iso(new Date(d.getFullYear(),d.getMonth()+inc,1,12));
const monthEnd = (d:Date, inc=0) => shift(monthStart(d,inc+1),-1);
// Calendar dates are evaluated at local noon; UTC civil day numbers avoid DST drift.
const civilNumber = (x:string) => {
  const [y,m,d] = x.split("-").map(Number);
  return Date.UTC(y,m-1,d) / 86400000;
};
export const daysIn = (r:DateRange) => civilNumber(r.end)-civilNumber(r.start)+1;
export const includesDate = (r:DateRange,d:string) => d>=r.start&&d<=r.end;
export function periodRange(today:string, mode:Period, offset=0):DateRange {
  const d=day(today);
  if(mode==="week"||mode==="biweek"){
    const length=mode==="week"?7:14;
    const monday=shift(today,-((d.getDay()+6)%7));
    const start=shift(monday,offset*length);
    return {start,end:shift(start,length-1)};
  }
  if(mode==="half"){
    const index=(d.getFullYear()*12+d.getMonth())*2+(d.getDate()>15?1:0)+offset;
    const m=Math.floor(index/2), h=((index%2)+2)%2;
    const date=new Date(Math.floor(m/12),((m%12)+12)%12,1,12);
    const start=monthStart(date);
    return h===0?{start,end:start.slice(0,8)+"15"}:{start:start.slice(0,8)+"16",end:monthEnd(date)};
  }
  if(mode==="year"){
    const year=d.getFullYear()+offset;
    return {start:year+"-01-01",end:year+"-12-31"};
  }
  const length=mode==="twoMonths"?2:1;
  const start=monthStart(d,offset*length);
  return {start,end:monthEnd(d,offset*length+length-1)};
}
export type PlannedFlow = {id:string; date:string; name:string; amount:number; type:"income"|"bill"; entry?:Entry; benefit?:string; overdue:boolean};
export type SpendingGroup = {category:string; amount:number; count:number; pending?:number; target?:number};
export type Bucket = DateRange & {income:number; expense:number; expectedIncome:number; expectedBills:number; pending:number; net:number};
export type Plan = {
  low:{amount:number;date:string};range:DateRange; closed:boolean; actualIncome:number; actualExpense:number; actualNet:number;
  expectedIncome:number; expectedBills:number; pendingExpense:number; pendingIncome:number; projectedNet:number;
  cashNow:number; cardDebt:number; reserved:number; cashAfterBills:number; projectedCash:number; overdue:number;
  groups:SpendingGroup[]; buckets:Bucket[]; flows:PlannedFlow[];
  postedCount:number; pendingCount:number; excludedUsd:number; hasInputs:boolean;
};
function periodTarget(amount:number,r:DateRange) {
  let result=0;
  // Prorate a monthly budget by the number of included civil days per month.
  for (let start=r.start; start<=r.end;){
    const date=day(start), limit=monthEnd(date), end=limit<r.end?limit:r.end;
    result+=amount*daysIn({start,end})/daysIn({start:monthStart(date),end:limit});
    start=shift(end,1);
  }
  return Math.round(result);
}
export function makePlan(d:Data,today:string,r:DateRange,benefits:Record<string,string[]>):Plan {
  const closed=r.end<today;
  const {flows,ledger,pending:unposted,available:cashNow,cards:cardDebt,reserved,safe:cashAfterBills,forecast:projectedCash}=financialState(d,today,r.end,benefits);
  const posted=ledger.filter(x=>includesDate(r,x.date));
  const pending=unposted.filter(x=>includesDate(r,x.date));
  const inRange=flows.filter(x=>includesDate(r,x.date));
  const total=(items:Tx[],positive:boolean)=>sum(items.filter(x=>positive?x.amount>0:x.amount<0).map(x=>Math.abs(x.amount)));
  const actualIncome=total(posted,true),actualExpense=total(posted,false);
  const pendingExpense=total(pending,false), pendingIncome=total(pending,true);
  const expectedIncome=sum(inRange.filter(x=>x.type==="income").map(x=>x.amount));
  const expectedBills=sum(inRange.filter(x=>x.type==="bill").map(x=>x.amount));
  const actualNet=actualIncome-actualExpense;
  const projectedNet=actualNet+(closed?0:expectedIncome-expectedBills-pendingExpense);
  const overdue=sum(flows.filter(x=>x.type==="bill"&&x.overdue).map(x=>x.amount));
  const groups=new Map<string,SpendingGroup>();
  for(const x of posted){
    if(x.amount>=0)continue;
    const key=x.category||"Other",g=groups.get(key)||{category:key,amount:0,count:0};
    g.amount-=x.amount;g.count++;groups.set(key,g);
  }
  for(const x of pending){
    if(x.amount>=0)continue;
    const key=x.category||"Other",g:SpendingGroup=groups.get(key)||{category:key,amount:0,count:0};
    g.pending=(g.pending||0)-x.amount;groups.set(key,g);
  }
  for(const e of d.entries){
    if(e.type!=="budget"||e.done||e.amount<=0)continue;
    const g=groups.get(e.name)||{category:e.name,amount:0,count:0};
    g.target=(g.target||0)+periodTarget(e.amount,r);groups.set(e.name,g);
  }
  const groupsSorted=[...groups.values()].sort((a,b)=>b.amount-a.amount);
  const buckets:Bucket[]=[];
  const step=Math.max(1,Math.ceil(daysIn(r)/7));
  for(let start=r.start;start<=r.end;){
    const nextEnd=shift(start,step-1),end=nextEnd<r.end?nextEnd:r.end;
    const window={start,end},p=posted.filter(x=>includesDate(window,x.date)),q=pending.filter(x=>includesDate(window,x.date));
    const f=inRange.filter(x=>includesDate(window,x.date));
    const income=total(p,true),expense=total(p,false),expectedIncome=sum(f.filter(x=>x.type==="income").map(x=>x.amount)),expectedBills=sum(f.filter(x=>x.type==="bill").map(x=>x.amount)),pendingDebit=total(q,false);
    buckets.push({...window,income,expense,expectedIncome,expectedBills,pending:pendingDebit,net:income-expense+(closed?0:expectedIncome-expectedBills-pendingDebit)});
    start=shift(end,1);
  }
  // Reserve pending debits, card debt and goals now. Model debits before
  // income on the same day, so a positive period total cannot hide a dip.
  let running=cashAfterBills+sum(flows.filter(f=>f.type==="bill").map(f=>f.amount));
  let low={amount:running,date:today};
  for(const flow of [...flows].sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type))){
    running+=flow.type==="bill"?-flow.amount:flow.amount;
    if(running<low.amount)low={amount:running,date:flow.date<today?today:flow.date};
  }
  return {low,range:r,closed,actualIncome,actualExpense,actualNet,expectedIncome,expectedBills,pendingExpense,pendingIncome,projectedNet,cashNow,cardDebt,reserved,cashAfterBills,projectedCash,overdue,groups:groupsSorted,buckets,flows:inRange,postedCount:posted.length,pendingCount:pending.length,excludedUsd:d.tx.filter(x=>includesDate(r,x.date)&&d.accounts.some(a=>a.id===x.account&&a.usd)).length,hasInputs:d.tx.length>0||d.accounts.some(a=>a.balance!==0)||d.entries.some(e=>!e.done&&(e.type==="bill"||e.type==="pay"))||Object.values(d.benefits).some(v=>v>0)};
}
