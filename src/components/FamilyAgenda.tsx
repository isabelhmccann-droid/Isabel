import React,{useContext,useMemo,useState} from "react";
import {View,Pressable,ScrollView,Text} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {Data,Entry,day,dates,shift} from "../model";
import {Theme,T,Card,Btn,Icon} from "./ui";
type Props={data:Data;today:string;fr:boolean;money:(n:number)=>string;onEntry:(e:Entry)=>void;onDay:(date:string)=>void;onAddTask:()=>void;onAddEvent:()=>void;onCalendar:()=>void};
const icons:Partial<Record<Entry["type"],Icon>>={task:"checkbox-outline",event:"calendar-outline",bill:"receipt-outline",pay:"wallet-outline"};
export function FamilyAgenda(p:Props){
 const c=useContext(Theme),t=(a:string,b:string)=>p.fr?b:a, locale=p.fr?"fr-CA":"en-CA";
 const [span,setSpan]=useState(7),[member,setMember]=useState(""),[kind,setKind]=useState("all"),[selected,setSelected]=useState<string|undefined>(),[all,setAll]=useState(false);
 const owner=p.data.people.some(x=>x.id===member)?member:"";
 const end=shift(p.today,span-1);
 const eligible=useMemo(()=>p.data.entries.filter(e=>!e.done&&!!icons[e.type]&&(!owner||e.person===owner||!e.person)&&(kind==="all"||e.type===kind)),[p.data.entries,owner,kind]);
 const rows=useMemo(()=>{
   const occurrences:{e:Entry,date:string,overdue:boolean}[]=[];
   for(const e of eligible){
     if(e.date<p.today&&(e.type==="task"||e.type==="bill"))occurrences.push({e,date:e.date,overdue:true});
     for(const date of dates(e,end).filter(x=>x>=p.today))occurrences.push({e,date,overdue:false});
   }
   return occurrences.sort((a,b)=>a.date.localeCompare(b.date)||a.e.name.localeCompare(b.e.name));
 },[eligible,end,p.today]);
 const ownerNames=Object.fromEntries(p.data.people.map(x=>[x.id,x.name]));
 const filtered=selected?rows.filter(x=>x.date===selected):rows;
 const late=rows.filter(x=>x.overdue).length, upcoming=rows.length-late;
 const pill=(label:string,active:boolean,on:()=>void,key?:string)=><Pressable key={key||label} accessibilityRole="button" accessibilityState={{selected:active}} onPress={on} style={({pressed})=>({paddingHorizontal:12,paddingVertical:9,minHeight:37,borderRadius:12,backgroundColor:active?c.accent:c.tint,opacity:pressed?0.65:1})}><T size={13} bold color={active?c.bg:c.accent}>{label}</T></Pressable>;
 const reset=()=>{setSelected(undefined);setAll(false)};
 return <Card>
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><View style={{flex:1}}><T bold size={21}>{t("Family agenda","Agenda familial")}</T><T color={c.muted} size={13}>{t("Plan together, day by day","Organisez la famille jour après jour")}</T></View><Pressable accessibilityRole="button" onPress={p.onCalendar} hitSlop={8}><Ionicons name="calendar-outline" color={c.accent} size={25}/></Pressable></View>
   <View style={{flexDirection:"row",gap:8}}>
     <View style={{flex:1,padding:12,backgroundColor:c.tint,borderRadius:15,gap:4}}><T size={24} bold color={c.accent}>{upcoming}</T><T size={12} color={c.muted}>{t("Scheduled","Planifiés")}</T></View>
     <View style={{flex:1,padding:12,backgroundColor:c.bg,borderRadius:15,gap:4,borderWidth:1,borderColor:c.line}}><T size={24} bold color={late?c.danger:c.ink}>{late}</T><T size={12} color={c.muted}>{t("Overdue","En retard")}</T></View>
   </View>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
     {[[1,t("Today","Aujourd’hui")],[7,t("7 days","7 jours")],[30,t("30 days","30 jours")]].map(([n,label])=>pill(String(label),span===n,()=>{setSpan(Number(n));reset()},String(n)))}
   </View>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}} keyboardShouldPersistTaps="handled">
     {pill(t("Everyone","Tous"),owner==="",()=>{setMember("");reset()},"all")}
     {p.data.people.map(x=>pill(x.name,owner===x.id,()=>{setMember(x.id);reset()},x.id))}
   </ScrollView>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
     {pill(t("All types","Tous types"),kind==="all",()=>{setKind("all");reset()})}
     {(["task","event","bill","pay"] as const).map(x=>pill(x==="task"?t("Chores","Tâches"):x==="event"?t("Events","Activités"):x==="bill"?t("Bills","Factures"):t("Paydays","Paies"),kind===x,()=>{setKind(x);reset()},x))}
   </ScrollView>
   {span>1&&<View style={{flexDirection:"row",justifyContent:"space-between",gap:4}}>
     {Array.from({length:Math.min(span,7)},(_,i)=>{
       const date=shift(p.today,i),active=selected===date,has=rows.some(x=>x.date===date);
       return <Pressable accessibilityRole="button" accessibilityLabel={day(date).toLocaleDateString(locale,{weekday:"long",month:"long",day:"numeric"})} accessibilityState={{selected:active}} key={date} onPress={()=>{setSelected(active?undefined:date);setAll(false)}} style={({pressed})=>({flex:1,minWidth:0,borderRadius:13,minHeight:57,alignItems:"center",justifyContent:"center",gap:3,backgroundColor:active?c.accent:c.bg,borderWidth:1,borderColor:active?c.accent:c.line,opacity:pressed?0.65:1})}>
         <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:10,color:active?c.bg:c.muted}}>{day(date).toLocaleDateString(locale,{weekday:"short"})}</Text><T bold color={active?c.bg:c.ink}>{day(date).getDate()}</T><View style={{width:5,height:5,borderRadius:3,backgroundColor:has?(active?c.bg:c.accent):"transparent"}}/>
       </Pressable>;
     })}
   </View>}
   {selected&&<Pressable accessibilityRole="button" onPress={reset}><T color={c.accent} bold size={13}>{t("Show entire period","Afficher toute la période")}</T></Pressable>}
   {!filtered.length&&<T color={c.muted}>{t("Nothing scheduled for this selection.","Rien de prévu pour cette sélection.")}</T>}
   {(all?filtered.slice(0,80):filtered.slice(0,7)).map(({e,date,overdue})=><Pressable key={e.id+date} accessibilityRole="button" onPress={()=>date===e.date?p.onEntry(e):p.onDay(date)} style={({pressed})=>({minHeight:56,flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:1,borderColor:c.line,opacity:pressed?0.65:1})}>
     <View style={{width:39,height:39,borderRadius:13,backgroundColor:c.tint,alignItems:"center",justifyContent:"center"}}><Ionicons name={icons[e.type]||"calendar-outline"} color={c.accent} size={21}/></View>
     <View style={{flex:1,gap:4}}><T bold>{e.name}</T><T size={12} color={overdue?c.danger:c.muted}>{overdue?t("Overdue","En retard")+" · ":""}{day(date).toLocaleDateString(locale,{weekday:"short",month:"short",day:"numeric"})}{e.time?" · "+e.time:""} · {ownerNames[e.person]||t("Everyone","Tous")}</T></View>
     {(e.type==="bill"||e.type==="pay")&&<T bold color={e.type==="bill"?c.danger:c.accent}>{p.money(e.type==="bill"?-e.amount:e.amount)}</T>}<Ionicons name="chevron-forward" color={c.muted} size={15}/>
   </Pressable>)}
   {filtered.length>7&&<Btn name={all?t("Show less","Voir moins"):t("More scheduled items","Plus d’éléments")} on={()=>setAll(!all)}/>}
   {all&&filtered.length>80&&<T color={c.muted} size={12}>{t("Open the calendar to view additional dates.","Ouvrez le calendrier pour les autres dates.")}</T>}
   <View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn primary name={t("Add chore","Ajouter une tâche")} on={p.onAddTask}/></View><View style={{flex:1}}><Btn name={t("Add event","Ajouter activité")} on={p.onAddEvent}/></View></View>
 </Card>;
}
