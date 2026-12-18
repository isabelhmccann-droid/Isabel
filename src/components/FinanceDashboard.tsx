import React, {useContext,useMemo,useState} from "react";
import {View,Text,Pressable,TextInput} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {Data,day} from "../model";
import {Period,DateRange,PlannedFlow,periodModes,periodRange,makePlan} from "../planner";
import {T,Card,Btn,Theme,Icon} from "./ui";

type Props={
  data:Data;today:string;benefits:Record<string,string[]>;period:Period;offset:number;
  onPeriod:(p:Period)=>void;onOffset:(n:number)=>void;hidden:boolean;onHide:()=>void;
  fr:boolean;compact?:boolean;money:(n:number)=>string;categories:Record<string,string>;
  onActivity:(range:DateRange,kind?:"in"|"out"|"all",category?:string)=>void;
  onAccounts:()=>void;onOverview:()=>void;onPlan:()=>void;onFlow:(flow:PlannedFlow)=>void;
  onExpense:()=>void;onIncome:()=>void;onImport:()=>void;onBill:()=>void;
};
const modeLabels:Record<Period,[string,string]>={
  week:["Week","Semaine"],biweek:["2 weeks","2 semaines"],half:["Half month","Demi-mois"],
  month:["Month","Mois"],twoMonths:["2 months","2 mois"],year:["Year","Année"]
};
const categoryIcons:Record<string,Icon>={
  Groceries:"basket-outline",Housing:"home-outline",Utilities:"flash-outline",
  Transport:"car-outline",Dining:"restaurant-outline",Interac:"swap-horizontal-outline",Other:"pricetag-outline"
};
export function FinanceDashboard(p:Props){
  const c=useContext(Theme), t=(a:string,b:string)=>p.fr?b:a, locale=p.fr?"fr-CA":"en-CA";
  const [bucket,setBucket]=useState(0),[allCats,setAllCats]=useState(false),[scenario,setScenario]=useState(false);
  const [extraIncome,setExtraIncome]=useState(""),[extraSpend,setExtraSpend]=useState("");
  const range=useMemo(()=>periodRange(p.today,p.period,p.offset),[p.today,p.period,p.offset]);
  const plan=useMemo(()=>makePlan(p.data,p.today,range,p.benefits),[p.data,p.today,range,p.benefits]);
  const short=(x:string)=>day(x).toLocaleDateString(locale,{month:"short",day:"numeric"});
  const rangeLabel=(r:DateRange)=>short(r.start)+" – "+day(r.end).toLocaleDateString(locale,{month:"short",day:"numeric",year:"numeric"});
  const current=p.offset===0;
  const go=(n:number)=>{setBucket(0);p.onOffset(n)};
  const actualLabel=plan.closed?t("Recorded surplus","Surplus enregistré"):t("Projected surplus","Surplus prévu");
  const out=plan.actualExpense+(plan.closed?0:plan.expectedBills+plan.pendingExpense);
  const income=plan.actualIncome+(plan.closed?0:plan.expectedIncome);
  const value=plan.closed?plan.actualNet:plan.projectedNet;
  const colors={navy:"#112F40",paper:"#FFF9EE",gold:"#ECC98D",muted:"#BECCD4",positive:"#9BE6C3",negative:"#FFB4A3"};
  const amountColor=value<0?colors.negative:colors.paper;
  const heading=(label:string,action?:{label:string;on:()=>void})=>(
    <View style={{flexDirection:"row",alignItems:"center",gap:10,justifyContent:"space-between"}}>
      <View style={{flex:1}}><T bold size={20}>{label}</T></View>
      {action&&<Pressable accessibilityRole="button" onPress={action.on} hitSlop={8}><T size={13} bold color={c.accent}>{action.label}</T></Pressable>}
    </View>
  );
  const metric=(label:string,value:number,detail:string,icon:Icon,on:()=>void,negative=false)=>(
    <Pressable accessibilityRole="button" onPress={on} style={({pressed})=>({flex:1,minWidth:0,gap:7,backgroundColor:c.card,borderRadius:20,padding:14,borderWidth:1,borderColor:c.line,opacity:pressed ? 0.7 : 1})}>
      <View style={{height:34,width:34,borderRadius:12,backgroundColor:c.tint,alignItems:"center",justifyContent:"center"}}>
        <Ionicons name={icon} size={19} color={c.accent}/>
      </View>
      <T size={13} color={c.muted}>{label}</T>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{color:negative?c.danger:c.ink,fontWeight:"700",fontSize:21,fontVariant:["tabular-nums"]}}>{p.money(value)}</Text>
      <T size={12} color={c.muted}>{detail}</T>
    </Pressable>
  );
  const quick=(label:string,icon:Icon,on:()=>void)=>(
    <Pressable accessibilityRole="button" onPress={on} style={({pressed})=>({flex:1,minWidth:0,alignItems:"center",gap:7,paddingVertical:10,borderRadius:16,backgroundColor:c.card,borderWidth:1,borderColor:c.line,opacity:pressed ? 0.65 : 1})}>
      <View style={{width:38,height:38,borderRadius:14,backgroundColor:c.tint,alignItems:"center",justifyContent:"center"}}>
        <Ionicons name={icon} color={c.accent} size={22}/>
      </View><T size={12} bold center>{label}</T>
    </Pressable>
  );
  const breakdown=(label:string,n:number,negative=false)=>(
    <View key={label} style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,minHeight:33}}>
      <View style={{flex:1}}><T size={14} color={c.muted}>{label}</T></View>
      <T bold color={negative?c.danger:c.ink}>{p.money(n)}</T>
    </View>
  );
  const selected=plan.buckets[Math.min(bucket,plan.buckets.length-1)];
  const max=Math.max(1,...plan.buckets.map(x=>Math.abs(x.net)));
  const parse=(s:string)=>{const x=s.trim();if(!x)return 0;const n=Number(x.replace(",","."));return /^\d+(?:[.,]\d{0,2})?$/.test(x)&&n<=1e8?Math.round(n*100):NaN};
  const si=parse(extraIncome),ss=parse(extraSpend),valid=Number.isFinite(si)&&Number.isFinite(ss);
  return <View style={{gap:14}}>
    <Card>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
        <T size={13} bold color={c.accent}>{t("Financial period","Période financière")}</T>
        {!current&&<Pressable accessibilityRole="button" hitSlop={8} onPress={()=>go(0)}><T color={c.accent} bold size={13}>{t("Current","Actuelle")}</T></Pressable>}
      </View>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {periodModes.map(mode=><Pressable key={mode} accessibilityRole="button" accessibilityState={{selected:p.period===mode}} onPress={()=>{setBucket(0);p.onPeriod(mode)}} style={({pressed})=>({flexBasis:"31%",flexGrow:1,minHeight:38,alignItems:"center",justifyContent:"center",paddingHorizontal:4,borderRadius:11,backgroundColor:p.period===mode?c.accent:c.tint,opacity:pressed ? 0.7 : 1})}>
          <Text style={{fontSize:12,fontWeight:"700",textAlign:"center",color:p.period===mode?c.bg:c.accent}}>{modeLabels[mode][p.fr?1:0]}</Text>
        </Pressable>)}
      </View>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Previous period","Période précédente")} disabled={p.offset<=-120} onPress={()=>go(p.offset-1)} style={{width:42,height:42,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:c.tint,opacity:p.offset<=-120 ? 0.4 : 1}}>
          <Ionicons name="chevron-back" size={20} color={c.accent}/>
        </Pressable>
        <View style={{flex:1}}><T center bold size={14}>{rangeLabel(range)}</T></View>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Next period","Période suivante")} disabled={p.offset>=120} onPress={()=>go(p.offset+1)} style={{width:42,height:42,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:c.tint,opacity:p.offset>=120 ? 0.4 : 1}}>
          <Ionicons name="chevron-forward" size={20} color={c.accent}/>
        </Pressable>
      </View>
    </Card>
    <View style={{backgroundColor:colors.navy,borderRadius:26,padding:21,gap:15}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
        <View style={{flex:1}}><T bold color={colors.gold} size={15}>{actualLabel} · CAD</T></View>
        <Pressable accessibilityRole="button" accessibilityLabel={p.hidden?t("Show amounts","Afficher les montants"):t("Hide amounts","Masquer les montants")} onPress={p.onHide} hitSlop={12}>
          <Ionicons name={p.hidden?"eye-off-outline":"eye-outline"} color={colors.paper} size={23}/>
        </Pressable>
      </View>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{color:amountColor,fontSize:40,fontWeight:"700",letterSpacing:-1,fontVariant:["tabular-nums"]}}>{p.money(value)}</Text>
      {!p.hidden&&plan.hasInputs&&<View style={{alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:6,borderRadius:12,paddingHorizontal:10,paddingVertical:6,backgroundColor:value<0?"#663D3D":"#215747"}}>
        <Ionicons name={value<0?"alert-circle-outline":"checkmark-circle-outline"} size={16} color={value<0?colors.negative:colors.positive}/>
        <T color={value<0?colors.negative:colors.positive} bold size={12}>{value<0?t("Shortfall","Déficit"):t("Positive or balanced","Positif ou équilibré")}</T>
      </View>}
      {!plan.hasInputs&&<T size={13} color={colors.muted}>{t("Add transactions, bills and paydays to see your household forecast.","Ajoutez des opérations, factures et revenus pour voir vos prévisions.")}</T>}
      <View style={{height:1,backgroundColor:"#355466"}}/>
      <View style={{flexDirection:"row",gap:12}}>
        <View style={{flex:1,gap:5}}><T size={12} color={colors.muted}>{t("Recorded net","Net enregistré")}</T><T color={colors.paper} size={18} bold>{p.money(plan.actualNet)}</T></View>
        <View style={{flex:1,gap:5}}><T size={12} color={colors.muted}>{t("Scheduled net","Net prévu")}</T><T color={colors.paper} size={18} bold>{p.money(plan.expectedIncome-plan.expectedBills)}</T></View>
      </View>
      <T size={12} color={colors.muted}>{plan.closed?t("Posted CAD transactions; transfers excluded.","Opérations CAD comptabilisées, hors virements."):t("Recorded activity + scheduled amounts − pending expenses. Not your bank balance.","Opérations enregistrées + prévisions − dépenses en attente. Ce n’est pas le solde bancaire.")}</T>
    </View>
    <View style={{flexDirection:"row",gap:10}}>
      {metric(plan.closed?t("Income","Revenus"):t("Expected income total","Revenus estimés"),income,t("Recorded","Enregistré")+" "+p.money(plan.actualIncome),"arrow-down-circle-outline",()=>p.onActivity(range,"in"))}
      {metric(plan.closed?t("Spending","Dépenses"):t("Expected spending total","Dépenses estimées"),out,t("Recorded","Enregistré")+" "+p.money(plan.actualExpense),"arrow-up-circle-outline",()=>p.onActivity(range,"out"),true)}
    </View>
    <View style={{flexDirection:"row",gap:7}}>
      {quick(t("Expense","Dépense"),"remove-circle-outline",p.onExpense)}
      {quick(t("Income","Revenu"),"add-circle-outline",p.onIncome)}
      {quick(t("Bill","Facture"),"receipt-outline",p.onBill)}
      {quick(t("Import","Importer"),"cloud-download-outline",p.onImport)}
    </View>
    {!p.compact&&<>
      <Card>
        {heading(t("Cash-flow timeline","Flux de trésorerie"),{label:t("Transactions","Opérations"),on:()=>p.onActivity(range,"all")})}
        {p.hidden?<T color={c.muted}>{t("Amounts and chart hidden","Montants et graphique masqués")}</T>:<>
          <View style={{flexDirection:"row",gap:5,alignItems:"flex-end"}}>
            {plan.buckets.map((b,i)=>{const bar=Math.max(2,Math.round(Math.abs(b.net)/max*47)),pos=b.net>=0;return <Pressable key={b.start} accessibilityRole="button" accessibilityState={{selected:selected.start===b.start}} accessibilityLabel={rangeLabel(b)+", "+p.money(b.net)} onPress={()=>setBucket(i)} style={({pressed})=>({flex:1,alignItems:"center",minWidth:0,gap:5,padding:3,borderRadius:11,borderWidth:1,borderColor:selected.start===b.start?c.accent:"transparent",backgroundColor:selected.start===b.start?c.tint:"transparent",opacity:pressed ? 0.7 : 1})}>
              <View style={{height:48,width:"85%",justifyContent:"flex-end"}}>{pos&&<View style={{height:bar,borderTopLeftRadius:5,borderTopRightRadius:5,backgroundColor:b.net===0?c.line:c.accent}}/>}</View>
              <View style={{height:1,width:"100%",backgroundColor:c.muted}}/>
              <View style={{height:48,width:"85%",justifyContent:"flex-start"}}>{!pos&&<View style={{height:bar,borderBottomLeftRadius:5,borderBottomRightRadius:5,backgroundColor:c.danger}}/>}</View>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:10,color:c.muted,fontWeight:selected.start===b.start?"700":"400"}}>{day(b.start).getDate()}{p.period==="year"?"/"+(day(b.start).getMonth()+1):""}</Text>
            </Pressable>})}
          </View>
          <View style={{backgroundColor:c.bg,borderRadius:15,padding:13,gap:6}}>
            <T bold size={14}>{rangeLabel(selected)}</T>
            {breakdown(t("Income","Revenus"),selected.income+selected.expectedIncome)}
            {breakdown(t("Outflow","Sorties"),selected.expense+selected.expectedBills+(plan.closed?0:selected.pending),true)}
            {breakdown(t("Net","Net"),selected.net,selected.net<0)}
            <Btn name={t("See these transactions","Voir ces opérations")} on={()=>p.onActivity(selected,"all")}/>
          </View>
        </>}
      </Card>
      {!plan.closed&&<Card>
        {heading(t("Cash cushion","Marge de trésorerie"),{label:t("Accounts","Comptes"),on:p.onAccounts})}
        <T size={30} bold color={plan.projectedCash<0?c.danger:c.accent}>{p.money(plan.projectedCash)}</T>
        <T color={c.muted} size={13}>{t("Conservative estimate from today through selected period end.","Estimation prudente d’aujourd’hui à la fin de la période.")}</T>
        {!p.hidden&&plan.hasInputs&&<View style={{padding:14,borderRadius:14,gap:6,backgroundColor:c.bg}}>
          <T bold color={plan.low.amount<0?c.danger:c.accent}>{plan.low.amount<0?t("Projected shortfall","Manque prévu"):t("Lowest projected cushion","Marge minimale prévue")} · {short(plan.low.date)}</T>
          <T bold size={22}>{p.money(Math.abs(plan.low.amount))}</T>
          <T size={12} color={c.muted}>{t("Includes overdue bills today and puts bills before same-day pay. Unplanned spending is excluded.","Inclut les retards aujourd’hui et place les factures avant la paie du jour. Dépenses imprévues exclues.")}</T>
        </View>}
        {breakdown(t("Current cash & savings","Liquidités actuelles"),plan.cashNow)}
        {breakdown(t("Card debt reserve","Réserve pour cartes"),-plan.cardDebt,true)}
        {breakdown(t("Savings goals reserved","Épargne réservée"),-plan.reserved,true)}
        {breakdown(t("Bills & pending reserve","Réserve factures et attente"),plan.cashAfterBills-(plan.cashNow-plan.cardDebt-plan.reserved),true)}
        {breakdown(t("Expected future income","Revenus futurs prévus"),plan.projectedCash-plan.cashAfterBills)}
        {!!plan.overdue&&<View style={{backgroundColor:c.tint,borderRadius:12,padding:10}}><T bold color={c.danger}>{t("Overdue bills","Factures en retard")} · {p.money(plan.overdue)}</T></View>}
        <T size={12} color={c.muted}>{t("CAD only. Reserves may overlap with card-payment bills; reconcile them. pending debits are conservatively reserved.","CAD seulement. Certaines réserves peuvent se chevaucher; rapprochez les paiements de carte.")}</T>
      </Card>}
      <Card>
        {heading(t("Spending breakdown","Répartition des dépenses"),{label:t("Budgets","Budgets"),on:p.onPlan})}
        {!plan.groups.length&&<T color={c.muted}>{t("Imported or recorded expenses will appear here.","Les dépenses importées ou enregistrées apparaîtront ici.")}</T>}
        {(allCats?plan.groups:plan.groups.slice(0,5)).map(g=>{
          const cap=g.target;
          const percent=cap===undefined?(plan.actualExpense?g.amount/plan.actualExpense:0):(cap>0?g.amount/cap:0);
          return <Pressable key={g.category} accessibilityRole="button" onPress={()=>p.onActivity(range,"out",g.category)} style={({pressed})=>({gap:8,opacity:pressed ? 0.68 : 1,borderBottomWidth:1,borderColor:c.line,paddingBottom:12})}>
            <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
              <View style={{height:36,width:36,borderRadius:12,backgroundColor:c.tint,alignItems:"center",justifyContent:"center"}}><Ionicons name={categoryIcons[g.category]||"pricetag-outline"} size={18} color={c.accent}/></View>
              <View style={{flex:1,gap:3}}><T bold>{p.categories[g.category]||g.category}</T><T size={12} color={c.muted}>{g.count} {t("transactions","opérations")}{cap!==undefined?" · "+t("Period target","Cible période")+" "+p.money(cap):""}</T></View>
              <T bold color={cap!==undefined&&g.amount>cap?c.danger:c.ink}>{p.money(g.amount)}</T><Ionicons name="chevron-forward" size={14} color={c.muted}/>
            </View>
            {!p.hidden&&<View style={{height:6,backgroundColor:c.tint,borderRadius:6,overflow:"hidden"}}><View style={{height:6,width:(Math.min(1,Math.max(0,percent))*100+"%") as `${number}%`,backgroundColor:cap!==undefined&&g.amount>cap?c.danger:c.accent,borderRadius:6}}/></View>}
          </Pressable>
        })}
        {plan.groups.length>5&&<Btn name={allCats?t("Show fewer","Voir moins"):t("All categories","Toutes les catégories")} on={()=>setAllCats(!allCats)}/>}
        <T size={12} color={c.muted}>{t("Targets prorate monthly budgets across the chosen period.","Les cibles répartissent le budget mensuel sur la période.")}</T>
      </Card>
      {!plan.closed&&<Card>
        {heading(t("Upcoming money","Flux à venir"),{label:t("Manage plan","Gérer le plan"),on:p.onPlan})}
        {!plan.flows.length&&<T color={c.muted}>{t("No unpaid bills or scheduled income in this period.","Aucune facture ou rentrée prévue dans cette période.")}</T>}
        {plan.flows.slice(0,8).map(f=><Pressable accessibilityRole="button" key={f.id} onPress={()=>p.onFlow(f)} style={({pressed})=>({flexDirection:"row",alignItems:"center",gap:10,minHeight:51,opacity:pressed ? 0.65 : 1})}>
          <View style={{width:44,height:46,borderRadius:13,backgroundColor:c.tint,alignItems:"center",justifyContent:"center"}}><T size={11} color={c.muted}>{day(f.date).toLocaleDateString(locale,{month:"short"})}</T><T size={17} bold>{day(f.date).getDate()}</T></View>
          <View style={{flex:1,gap:4}}><T bold>{f.name}</T><T size={12} color={c.muted}>{f.overdue?t("Overdue","En retard"):f.type==="bill"?t("Bill due","Facture"):t("Expected income","Rentrée prévue")}</T></View>
          <T bold color={f.type==="bill"?c.danger:c.accent}>{p.money(f.type==="bill"?-f.amount:f.amount)}</T><Ionicons name="chevron-forward" size={14} color={c.muted}/>
        </Pressable>)}
        {plan.flows.length>8&&<Btn name={t("All scheduled items","Tous les éléments planifiés")} on={p.onPlan}/>}
      </Card>}
      {!plan.closed&&<Card>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:scenario}} onPress={()=>setScenario(!scenario)} style={{flexDirection:"row",alignItems:"center",gap:10}}>
          <View style={{width:42,height:42,borderRadius:14,backgroundColor:c.tint,alignItems:"center",justifyContent:"center"}}><Ionicons name="options-outline" size={24} color={c.accent}/></View>
          <View style={{flex:1,gap:3}}><T size={20} bold>{t("What if?","Et si ?")}</T><T size={13} color={c.muted}>{t("Test a change without altering your budget.","Testez un changement sans modifier votre budget.")}</T></View>
          <Ionicons name={scenario?"chevron-up":"chevron-down"} size={22} color={c.accent}/>
        </Pressable>
        {scenario&&p.hidden&&<T color={c.muted}>{t("Show amounts to use scenario inputs.","Affichez les montants pour utiliser la simulation.")}</T>}
        {scenario&&!p.hidden&&<View style={{gap:12}}>
          {[{label:t("Extra income · CAD","Revenu supplémentaire · CAD"),value:extraIncome,set:setExtraIncome},{label:t("Extra spending · CAD","Dépense supplémentaire · CAD"),value:extraSpend,set:setExtraSpend}].map(x=><View key={x.label} style={{gap:6}}>
            <T bold size={14}>{x.label}</T>
            <TextInput accessibilityLabel={x.label} value={x.value} onChangeText={x.set} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.muted} style={{padding:12,borderWidth:1,borderColor:c.line,borderRadius:13,color:c.ink,fontSize:19,backgroundColor:c.bg}}/>
            <View style={{flexDirection:"row",gap:7}}>
              {[25,100,500].map(v=><Pressable key={v} accessibilityRole="button" onPress={()=>x.set(String(((parse(x.value)||0)+v*100)/100))} style={{flex:1,minHeight:39,padding:9,borderRadius:11,backgroundColor:c.tint}}><T center color={c.accent} bold size={13}>+{p.hidden?"•••":"$"+v}</T></Pressable>)}
            </View>
          </View>)}
          {valid?<View style={{backgroundColor:c.tint,borderRadius:17,padding:15,gap:5}}><T color={c.accent} bold size={13}>{t("Scenario surplus","Surplus simulé")}</T><T bold size={31} color={value+si-ss<0?c.danger:c.ink}>{p.money(value+si-ss)}</T><T size={13} color={c.muted}>{t("Change","Variation")} {p.money(si-ss)}</T></View>:<T color={c.danger}>{t("Enter valid non-negative amounts.","Saisissez des montants positifs valides.")}</T>}
          <Btn name={t("Reset scenario","Réinitialiser")} on={()=>{setExtraIncome("");setExtraSpend("")}}/>
        </View>}
      </Card>}
      {!!plan.excludedUsd&&<T color={c.muted} size={12}>{t("USD activity is excluded from CAD totals.","Les opérations USD sont exclues des totaux CAD.")}</T>}
    </>}
    {p.compact&&<Btn name={t("Open full financial planner","Ouvrir le plan financier")} primary on={p.onOverview}/>}
  </View>;
}
