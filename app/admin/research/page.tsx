"use client";
import {useEffect,useState} from "react";
import * as XLSX from "xlsx";
import {createClient} from "@supabase/supabase-js";
const sb=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
export default function AdminResearch(){
 const [topics,setTopics]=useState<any[]>([]),[subs,setSubs]=useState<any[]>([]),[enabled,setEnabled]=useState(false),[max,setMax]=useState(10),[title,setTitle]=useState(""),[desc,setDesc]=useState(""),[edit,setEdit]=useState<any>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[deletingId,setDeletingId]=useState<string|null>(null),[error,setError]=useState(""),[message,setMessage]=useState("");
 const headers=async():Promise<Record<string,string>>=>{const {data:{session}}=await sb.auth.getSession();return session?.access_token?{Authorization:"Bearer "+session.access_token}:{}};
 const load=async()=>{setLoading(true);setError("");try{const h=await headers();if(!h.Authorization)throw new Error("انتهت جلسة مدير النظام. أعد تسجيل الدخول.");const r=await fetch("/api/research?action=submissions&ts="+Date.now(),{headers:h,cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"تعذر تحميل الأبحاث المقدمة.");setSubs(d.submissions||[]);const t=await fetch("/api/research?action=topics&ts="+Date.now(),{cache:"no-store"});const td=await t.json();setTopics(td.topics||[]);setEnabled(td.enabled===true);setMax(td.max_file_size_mb||10);setError("")}catch(e:any){setError(e?.message||"تعذر تحميل بيانات الأبحاث.");}finally{setLoading(false);}};
 useEffect(()=>{load()},[]);
 const saveTopic=async()=>{setError("");setMessage("");if(!title.trim()){setError("اكتب اسم عنوان البحث أولًا.");return}setBusy(true);try{const h=await headers();if(!h.Authorization){setError("انتهت جلسة مدير النظام. أعد تسجيل الدخول ثم حاول مرة أخرى.");return}const r=await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json",...h},body:JSON.stringify({action:"topic_save",id:edit?.id,title:title.trim(),description:desc,is_active:true})});const raw=await r.text();let d:any={};try{d=raw?JSON.parse(raw):{}}catch{d={error:raw}}if(!r.ok){setError(d.error||`تعذر حفظ عنوان البحث (HTTP ${r.status}).`);return}setTitle("");setDesc("");setEdit(null);setMessage("تم حفظ عنوان البحث بنجاح.");await load()}catch(e:any){setError(e?.message||"تعذر الاتصال بالخادم.")}finally{setBusy(false)}};
 const del=async(id:string)=>{if(!confirm("حذف عنوان البحث؟"))return;const h=await headers();await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json",...h},body:JSON.stringify({action:"topic_delete",id})});await load()};
 const setting=async()=>{const h=await headers();await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json",...h},body:JSON.stringify({action:"settings",enabled,max_file_size_mb:max})});setMessage("تم تحديث إعدادات الخدمة.");await load()};
 const grade=async(s:any)=>{const v=prompt("الدرجة من 20",String(s.academic_score??""));if(v===null)return;const f=prompt("ملاحظات التقييم",s.academic_feedback||"");const h=await headers();await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json",...h},body:JSON.stringify({action:"grade",id:s.id,score:Number(v),feedback:f||""})});await load()};
 const exportExcel=()=>{const rows=subs.map(s=>({"الاسم":s.trainees?.full_name||"","السجل المدني":s.trainees?.civil_id||"","عنوان البحث":s.research_topics?.title||"","الدرجة":s.academic_score??""}));if(!rows.length){setError("لا توجد أبحاث لتصديرها.");return}const ws=XLSX.utils.json_to_sheet(rows);ws["!cols"]=[{wch:28},{wch:18},{wch:45},{wch:12}];const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"مقدمو الأبحاث");XLSX.writeFile(wb,"بيانات_مقدمي_الأبحاث.xlsx");setMessage("تم تصدير بيانات مقدمي الأبحاث بنجاح.");};
 const deleteSubmission=async(s:any)=>{if(deletingId)return;if(!confirm(`هل تريد حذف بحث المتدرب ${s.trainees?.full_name||"المتدرب"}؟ سيتم حذف ملف PDF وسجل البحث نهائيًا.`))return;setError("");setMessage("");setDeletingId(s.id);try{const h=await headers();if(!h.Authorization)throw new Error("انتهت جلسة مدير النظام. أعد تسجيل الدخول.");const r=await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json",...h},body:JSON.stringify({action:"submission_delete",id:s.id})});const d=await r.json();if(!r.ok)throw new Error(d.error||"تعذر حذف البحث.");setMessage("تم حذف بحث المتدرب وملف PDF بنجاح.");await load()}catch(e:any){setError(e?.message||"تعذر حذف البحث.")}finally{setDeletingId(null)}};
 const download=async(id:string)=>{const h=await headers();const r=await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json",...h},body:JSON.stringify({action:"download",id})});const d=await r.json();if(d.url)window.open(d.url,"_blank")};
 return <main dir="rtl" style={{minHeight:"100vh",background:"#f4f8f7",padding:28,fontFamily:"Arial"}}><div style={{maxWidth:1250,margin:"auto"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:24}}><div><div style={{color:"#087f69",fontWeight:800}}>إدارة النظام</div><h1 style={{margin:"6px 0"}}>إدارة الأبحاث العلمية</h1><p style={{color:"#687b78"}}>تفعيل الخدمة وإدارة عناوين الأبحاث ومراجعة الدرجات.</p></div><a href="/" style={{textDecoration:"none",color:"#087f69",fontWeight:800}}>← العودة للإدارة</a></div>{error&&<div style={{padding:14,background:"#feecec",color:"#b42318",borderRadius:12,marginBottom:16}}>{error}</div>}{message&&<div style={{padding:14,background:"#eaf8f1",color:"#087f69",borderRadius:12,marginBottom:16}}>{message}</div>}
 <section style={panel}><h2>إعدادات الخدمة</h2><label style={row}><span>تفعيل خدمة الأبحاث للمتدربين</span><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/></label><label>الحد الأعلى للملف (MB)<input style={input} type="number" min={1} max={25} value={max} onChange={e=>setMax(Number(e.target.value))}/></label><button style={button} onClick={setting}>حفظ الإعدادات</button></section>
 <section style={panel}><h2>عناوين الأبحاث</h2><div style={{display:"grid",gridTemplateColumns:"1fr 2fr auto",gap:10}}><input style={input} placeholder="اسم عنوان البحث" value={title} onChange={e=>setTitle(e.target.value)}/><input style={input} placeholder="وصف اختياري" value={desc} onChange={e=>setDesc(e.target.value)}/><button type="button" style={{...button,opacity:busy ? 0.65 : 1}} disabled={busy} onClick={saveTopic}>{busy?"جاري الحفظ…":edit?"تحديث":"إضافة"}</button></div><div>{topics.map(t=><div key={t.id} style={item}><div style={{minWidth:0,flex:1}}><div style={topicTitle}>{t.title}</div><div style={topicDesc}>{t.description||"بدون وصف"}</div></div><div style={actions}><button style={secondaryButton} onClick={()=>{setEdit(t);setTitle(t.title);setDesc(t.description||"")}}>تعديل</button><button style={dangerButton} onClick={()=>del(t.id)}>حذف</button></div></div>)}</div></section>
 <section style={panel}>
  <div style={sectionHeader}>
    <div>
      <h2 style={{margin:"0 0 7px",fontSize:21,color:"#123c36"}}>الأبحاث المقدمة</h2>
      <div style={{color:"#687b78",fontSize:14}}>إجمالي الأبحاث: <strong style={{color:"#087f69"}}>{subs.length}</strong></div>
    </div>
    <div style={toolbarActions}>
      <button type="button" style={secondaryButton} onClick={load} disabled={loading}>{loading?"جاري التحديث…":"↻ تحديث البيانات"}</button>
      <button type="button" style={{...button,opacity:loading||subs.length===0?0.55:1}} onClick={exportExcel} disabled={loading||subs.length===0}>تصدير Excel</button>
    </div>
  </div>
  {loading&&subs.length===0&&<div style={emptyState}>جاري تحميل الأبحاث…</div>}
  {!loading&&subs.length===0&&<div style={emptyState}>لا توجد أبحاث مقدمة حاليًا.</div>}
  {subs.length>0&&<div style={tableWrap}>
    <table style={researchTable}>
      <thead><tr>
        <th style={th}>المتدرب</th><th style={th}>عنوان البحث والملف</th><th style={th}>النسخ / التشابه</th><th style={th}>الدرجة</th><th style={th}>الحالة</th><th style={{...th,textAlign:"center"}}>الإجراءات</th>
      </tr></thead>
      <tbody>{subs.map((s,i)=><tr key={s.id} style={{background:i%2===0?"#fff":"#f9fbfa"}}>
        <td style={td}><div style={{fontWeight:800,color:"#183c36"}}>{s.trainees?.full_name||"—"}</div><small style={mutedText}>{s.trainees?.civil_id||"—"}</small></td>
        <td style={td}><div style={{fontWeight:700,overflowWrap:"anywhere" as const}}>{s.research_topics?.title||"—"}</div></td>
        <td style={td}><span style={metricPill}>{s.plagiarism_percent??"—"}{s.plagiarism_percent!=null?"%":""}</span></td>
        <td style={td}><strong>{s.academic_score??"—"}</strong><span style={mutedText}> / 20</span></td>
        <td style={td}><span style={statusPill}>{s.status||"قيد المراجعة"}</span></td>
        <td style={{...td,textAlign:"center"}}><div style={actionGroup}>
          <button type="button" style={secondaryButton} onClick={()=>download(s.id)}>فتح PDF</button>
          <button type="button" style={secondaryButton} onClick={()=>grade(s)}>تعديل الدرجة</button>
          <button type="button" title="حذف بحث المتدرب" aria-label={`حذف بحث ${s.trainees?.full_name||""}`} disabled={!!deletingId} onClick={()=>deleteSubmission(s)} style={{...dangerButton,opacity:deletingId===s.id?0.65:1,cursor:deletingId?"wait":"pointer"}}>{deletingId===s.id?"جارٍ الحذف…":"🗑 حذف"}</button>
        </div></td>
      </tr>)}</tbody>
    </table>
  </div>}
</section></div></main>;
}
const panel={background:"#fff",padding:24,borderRadius:20,marginBottom:18,boxShadow:"0 6px 25px rgba(15,74,66,.06)"};const input={width:"100%",padding:12,border:"1px solid #d7e5e1",borderRadius:10,boxSizing:"border-box" as const};const button={background:"#087f69",color:"#fff",border:0,borderRadius:10,padding:"11px 18px",fontWeight:800,cursor:"pointer"};const row={display:"flex",justifyContent:"space-between",alignItems:"center",padding:"14px 0",borderBottom:"1px solid #edf2f1"};const item={display:"flex",justifyContent:"space-between",alignItems:"center",gap:18,padding:"16px 4px",borderBottom:"1px solid #edf2f1"};const topicTitle={fontSize:17,fontWeight:800,color:"#123c36",lineHeight:1.6,marginBottom:4};const topicDesc={fontSize:14,color:"#71817e",lineHeight:1.7};const actions={display:"flex",gap:8,flexShrink:0};const secondaryButton={background:"#eef6f3",color:"#087f69",border:"1px solid #cfe3dd",borderRadius:9,padding:"9px 14px",fontWeight:800,cursor:"pointer"};const dangerButton={background:"#fff1f0",color:"#b42318",border:"1px solid #f3c8c4",borderRadius:9,padding:"9px 14px",fontWeight:800,cursor:"pointer"};
const sectionHeader={display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap" as const,marginBottom:18};
const toolbarActions={display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" as const};
const emptyState={padding:28,textAlign:"center" as const,background:"#f7faf9",border:"1px dashed #cfe3dd",borderRadius:14,color:"#687b78",fontWeight:700};
const tableWrap={width:"100%",overflowX:"auto" as const,border:"1px solid #e5eeeb",borderRadius:14};
const researchTable={width:"100%",minWidth:900,tableLayout:"fixed" as const,borderCollapse:"separate" as const,borderSpacing:0,textAlign:"right" as const,fontSize:14};
const th={width:"16.666%",padding:"15px 10px",background:"#edf6f2",color:"#315b52",fontWeight:800,whiteSpace:"normal" as const,borderBottom:"1px solid #dceae5",textAlign:"right" as const};
const td={width:"16.666%",padding:"15px 10px",verticalAlign:"middle" as const,borderBottom:"1px solid #edf2f1",lineHeight:1.7,overflowWrap:"anywhere" as const};
const mutedText={color:"#82918d",fontSize:12,display:"inline-block" as const,marginTop:3};
const metricPill={display:"inline-block",padding:"4px 10px",borderRadius:20,background:"#f0f6f3",color:"#087f69",fontWeight:800};
const statusPill={display:"inline-block",padding:"5px 10px",borderRadius:20,background:"#fff7e8",color:"#946200",fontSize:12,fontWeight:800,whiteSpace:"nowrap" as const};
const actionGroup={display:"flex",alignItems:"center",justifyContent:"center",gap:7,flexWrap:"wrap" as const,minWidth:260};
