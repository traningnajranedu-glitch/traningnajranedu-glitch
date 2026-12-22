"use client";

import {useEffect, useRef, useState} from "react";
import {createClient} from "@supabase/supabase-js";
import * as XLSX from "xlsx";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

type Tab="overview"|"trainees"|"questions"|"exams"|"results";
type QuestionChoice={id?:string;choice_text:string;is_correct:boolean;choice_order:number};
type QuestionRow={id:string;bank_id:string|null;question_text:string;question_type:string;difficulty:string;explanation:string|null;points:number;status:string;ai_generated:boolean;approved_by:string|null;approved_at:string|null;question_choices:QuestionChoice[]};
type Trainee={id:string;civil_id:string;full_name:string;mobile:string|null;organization:string|null;department:string|null;course_name:string|null;active:boolean};
const emptyForm={civil_id:"",full_name:"",mobile:""};

export default function Home(){
 const [session,setSession]=useState(false),[loading,setLoading]=useState(true),[authLoading,setAuthLoading]=useState(false);
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[authError,setAuthError]=useState("");
 const [tab,setTab]=useState<Tab>("overview"),[civil,setCivil]=useState(""),[verified,setVerified]=useState<string|null>(null);
 const [trainees,setTrainees]=useState<Trainee[]>([]),[search,setSearch]=useState(""),[open,setOpen]=useState(false),[editing,setEditing]=useState<Trainee|null>(null);
 const [selectedTrainees,setSelectedTrainees]=useState<Set<string>>(new Set());
 const [removingTrainees,setRemovingTrainees]=useState(false);
 const selectAllRef=useRef<HTMLInputElement>(null);
 const [form,setForm]=useState(emptyForm),[error,setError]=useState(""),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const [importing,setImporting]=useState(false),[importSummary,setImportSummary]=useState<{ok:number;failed:number;errors:string[]}|null>(null);
 const [banks,setBanks]=useState<any[]>([]),[bankOpen,setBankOpen]=useState(false),[bankEditing,setBankEditing]=useState<any|null>(null),[bankName,setBankName]=useState(""),[bankDescription,setBankDescription]=useState("");
 const [questions,setQuestions]=useState<QuestionRow[]>([]),[questionOpen,setQuestionOpen]=useState(false),[questionEditing,setQuestionEditing]=useState<QuestionRow|null>(null),[qText,setQText]=useState(""),[qType,setQType]=useState("multiple_choice"),[qDifficulty,setQDifficulty]=useState("medium"),[qPoints,setQPoints]=useState("1"),[qExplanation,setQExplanation]=useState(""),[qBank,setQBank]=useState(""),[qChoices,setQChoices]=useState<QuestionChoice[]>([{choice_text:"",is_correct:true,choice_order:1},{choice_text:"",is_correct:false,choice_order:2}]),[qSaving,setQSaving]=useState(false);
 const [aiOpen,setAiOpen]=useState(false),[aiTopic,setAiTopic]=useState(""),[aiCount,setAiCount]=useState("5"),[aiType,setAiType]=useState("multiple_choice"),[aiDifficulty,setAiDifficulty]=useState("medium"),[aiBank,setAiBank]=useState(""),[aiGenerating,setAiGenerating]=useState(false);
 const [exams,setExams]=useState<any[]>([]),[results,setResults]=useState<any[]>([]),[resultsLoading,setResultsLoading]=useState(false),[resultExam,setResultExam]=useState(""),[examOpen,setExamOpen]=useState(false),[examEditing,setExamEditing]=useState<any|null>(null),[examTitle,setExamTitle]=useState(""),[examDescription,setExamDescription]=useState(""),[examInstructions,setExamInstructions]=useState(""),[examDuration,setExamDuration]=useState("30"),[examPassScore,setExamPassScore]=useState("60"),[examMaxAttempts,setExamMaxAttempts]=useState("1"),[examShuffleQ,setExamShuffleQ]=useState(true),[examShuffleC,setExamShuffleC]=useState(true),[examStart,setExamStart]=useState(""),[examEnd,setExamEnd]=useState(""),[examBank,setExamBank]=useState(""),[examQuestionIds,setExamQuestionIds]=useState<string[]>([]),[examSaving,setExamSaving]=useState(false);
 const fileRef=useRef<HTMLInputElement>(null);

 const loadTrainees=async()=>{
   setError("");
   const rows:Trainee[]=[];
   let lastId:string|undefined;
   while(true){
     let query=supabase.from("trainees").select("id,civil_id,full_name,mobile,organization,department,course_name,active").order("id").limit(200);
     if(lastId)query=query.gt("id",lastId);
     const {data,error}=await query;
     if(error){setError(error.message);return}
     if(!data.length)break;
     rows.push(...data);
     lastId=data[data.length-1].id;
   }
   setTrainees(rows.sort((a,b)=>a.full_name.localeCompare(b.full_name,"ar")));
 };
 useEffect(()=>{let mounted=true;supabase.auth.getSession().then(async({data})=>{if(!mounted)return;const logged=!!data.session;setSession(logged);if(logged){await loadTrainees();await loadQuestionData()}setLoading(false)});const {data:{subscription}}=supabase.auth.onAuthStateChange(async(_e,s)=>{setSession(!!s);if(s){await loadTrainees();await loadQuestionData()}else{setSelectedTrainees(new Set());setTrainees([]);setBanks([]);setQuestions([])}});return()=>{mounted=false;subscription.unsubscribe()}},[]);
 const login=async()=>{setAuthError("");setAuthLoading(true);const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setAuthError("بيانات الدخول غير صحيحة أو الحساب غير مصرح له كمدير.");setAuthLoading(false)};
 const logout=async()=>{await supabase.auth.signOut();setSession(false)};
 const saveTrainee=async()=>{setError("");setMessage("");if(!/^\d{10}$/.test(form.civil_id)){setError("السجل المدني يجب أن يتكون من 10 أرقام.");return}if(!form.full_name.trim()){setError("اسم المتدرب مطلوب.");return}setSaving(true);const payload={civil_id:form.civil_id,full_name:form.full_name.trim(),mobile:form.mobile.trim()||null};const result=editing?await supabase.from("trainees").update(payload).eq("id",editing.id):await supabase.from("trainees").insert(payload);if(result.error){setError(result.error.message);setSaving(false);return}await loadTrainees();setSaving(false);setOpen(false);setEditing(null);setForm(emptyForm);setMessage(editing?"تم تحديث بيانات المتدرب.":"تم حفظ المتدرب في قاعدة البيانات.")};
 const removeTrainees=async(ids:string[])=>{
   if(removingTrainees||!ids.length)return;
   if(!confirm(`هل تريد حذف سجلات المتدربين المحددين (${ids.length})؟ إذا كانت للمتدرب محاولات اختبار محفوظة فسيُعطّل حسابه وتُحفظ نتائجه. حذف السجل قد يزيل أيضًا تسليمات الأبحاث المرتبطة به.`))return;
   setRemovingTrainees(true);
   setError("");
   setMessage("");
   const completed=new Set<string>();
   const failures=new Set<string>();
   const disabledIds=new Set<string>();
   let deleted=0,disabled=0;
   try{
     for(let offset=0;offset<ids.length;offset+=5){
       await Promise.all(ids.slice(offset,offset+5).map(async id=>{
         try{
           const {count,error}=await supabase.from("attempts").select("id",{count:"exact",head:true}).eq("trainee_id",id);
           if(error||count===null)throw new Error(error?.message||"تعذر التحقق من محاولات الاختبار.");
           const action=count>0
             ? supabase.from("trainees").update({active:false}).eq("id",id)
             : supabase.from("trainees").delete().eq("id",id);
           const result=await action.select("id").maybeSingle();
           if(result.error||!result.data)throw new Error(result.error?.message||"لم يسمح النظام بتعديل السجل.");
           if(count>0){disabled++;disabledIds.add(id);}
           else deleted++;
           completed.add(id);
         }catch(error){
           failures.add(error instanceof Error?error.message:"تعذر إكمال العملية.");
         }
       }));
     }
     setSelectedTrainees(previous=>new Set([...previous].filter(id=>!completed.has(id))));
     setTrainees(previous=>previous.filter(t=>!completed.has(t.id)||disabledIds.has(t.id)).map(t=>disabledIds.has(t.id)?{...t,active:false}:t));
     await loadTrainees();
     const summary=`تم حذف ${deleted} من المتدربين وتعطيل ${disabled} ممن لديهم محاولات محفوظة.`;
     if(failures.size)setError(`${summary} تعذر إكمال العملية لـ ${ids.length-completed.size} سجل. ${[...failures].join(" ")}`);
     else setMessage(summary);
   }finally{
     setRemovingTrainees(false);
   }
 };
 const toggleActive=async(t:Trainee)=>{const {error}=await supabase.from("trainees").update({active:!t.active}).eq("id",t.id);if(error){setError(error.message);return}await loadTrainees()};
 const loadQuestionData=async()=>{
   const [bq,qq,cq,eq]=await Promise.all([
     supabase.from("question_banks").select("id,name,description,category_id").order("name"),
     supabase.from("questions").select("id,bank_id,question_text,question_type,difficulty,explanation,points,status,ai_generated,approved_by,approved_at").order("created_at",{ascending:false}),
     supabase.from("question_choices").select("id,question_id,choice_text,is_correct,choice_order").order("choice_order"),
     supabase.from("exams").select("id,title,description,instructions,duration_minutes,total_questions,pass_score,shuffle_questions,shuffle_choices,max_attempts,starts_at,ends_at,status,created_at").order("created_at",{ascending:false})
   ]);
   if(bq.error){setError(bq.error.message);return}
   if(qq.error){setError(qq.error.message);return}
   if(cq.error){setError(cq.error.message);return}
   if(eq.error){setError(eq.error.message);return}
   setExams(eq.data||[]);
   let bankData=bq.data||[];
   if(bankData.length===0){
     const {data:{user}}=await supabase.auth.getUser();
     const {data:createdBank,error:createError}=await supabase.from("question_banks").insert({
       name:"البنك الافتراضي لاختبارات المتدربين",
       description:"بنك أسئلة افتراضي يتم إنشاؤه تلقائيًا عند أول تشغيل للنظام، ويمكن تعديله أو حذفه لاحقًا.",
       created_by:user?.id||null
     }).select("id,name,description,category_id").single();
     if(createError){setError(createError.message);return}
     bankData=createdBank?[createdBank]:[];
     setMessage("تم إنشاء بنك الأسئلة الافتراضي تلقائيًا.");
   }
   setBanks(bankData);
   const grouped:any={};(cq.data||[]).forEach((x:any)=>{(grouped[x.question_id] ||= []).push({id:x.id,choice_text:x.choice_text,is_correct:x.is_correct,choice_order:x.choice_order})});
   setQuestions((qq.data||[]).map((x:any)=>({...x,question_choices:grouped[x.id]||[]})));
 };
 const openAIGenerator=()=>{setError("");setMessage("");setAiTopic("");setAiCount("5");setAiType("multiple_choice");setAiDifficulty("medium");setAiBank(banks[0]?.id||"");setAiOpen(true)};
 const generateAIQuestions=async()=>{
   setError("");setMessage("");
   if(!aiTopic.trim()){setError("موضوع الأسئلة مطلوب.");return}
   if(!aiBank){setError("اختر بنك الأسئلة.");return}
   const count=Math.min(20,Math.max(1,Number(aiCount)||5));
   setAiGenerating(true);
   try{
     const {data:{session:currentSession}}=await supabase.auth.getSession();
     if(!currentSession?.access_token)throw new Error("انتهت جلسة المدير، أعد تسجيل الدخول.");
     const res=await fetch("/api/ai/questions",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+currentSession.access_token},body:JSON.stringify({topic:aiTopic.trim(),count,type:aiType,difficulty:aiDifficulty,bank_id:aiBank})});
     const body=await res.json();
     if(!res.ok)throw new Error(body.error||"تعذر توليد الأسئلة.");
     setAiOpen(false);await loadQuestionData();setMessage("تم توليد "+body.created+" سؤالًا بالذكاء الاصطناعي كمسودات للمراجعة والاعتماد.");
   }catch(e){setError(e instanceof Error?e.message:"تعذر توليد الأسئلة.")}finally{setAiGenerating(false)}
 };
 const openBankAdd=()=>{setBankEditing(null);setBankName("");setBankDescription("");setBankOpen(true)};
 const openBankEdit=(b:any)=>{setBankEditing(b);setBankName(b.name);setBankDescription(b.description||"");setBankOpen(true)};
 const saveBank=async()=>{setError("");if(!bankName.trim()){setError("اسم بنك الأسئلة مطلوب.");return}const payload={name:bankName.trim(),description:bankDescription.trim()||null};const r=bankEditing?await supabase.from("question_banks").update(payload).eq("id",bankEditing.id):await supabase.from("question_banks").insert(payload);if(r.error){setError(r.error.message);return}setBankOpen(false);await loadQuestionData();setMessage(bankEditing?"تم تحديث بنك الأسئلة.":"تم إنشاء بنك الأسئلة.")};
 const deleteBank=async(id:string)=>{if(!confirm("حذف بنك الأسئلة؟ يجب ألا يحتوي على أسئلة مرتبطة."))return;const r=await supabase.from("question_banks").delete().eq("id",id);if(r.error){setError(r.error.message);return}await loadQuestionData();setMessage("تم حذف بنك الأسئلة.")};
 const resetQuestion=()=>{setQuestionEditing(null);setQText("");setQType("multiple_choice");setQDifficulty("medium");setQPoints("1");setQExplanation("");setQBank(banks[0]?.id||"");setQChoices([{choice_text:"",is_correct:true,choice_order:1},{choice_text:"",is_correct:false,choice_order:2}]);setQuestionOpen(true)};
 const openQuestionEdit=(q:QuestionRow)=>{setQuestionEditing(q);setQText(q.question_text);setQType(q.question_type);setQDifficulty(q.difficulty);setQPoints(String(q.points));setQExplanation(q.explanation||"");setQBank(q.bank_id||"");setQChoices(q.question_choices.length?q.question_choices.map((x,i)=>({...x,choice_order:i+1})): [{choice_text:"",is_correct:true,choice_order:1},{choice_text:"",is_correct:false,choice_order:2}]);setQuestionOpen(true)};
 const saveQuestion=async()=>{
   setError("");setMessage("");
   if(!qText.trim()){setError("نص السؤال مطلوب.");return}
   if(!qBank){setError("اختر بنك الأسئلة.");return}
   const clean=qChoices.filter(x=>x.choice_text.trim()).map((x,i)=>({...x,choice_text:x.choice_text.trim(),choice_order:i+1}));
   if((qType==="multiple_choice"||qType==="true_false")&&clean.length<2){setError("يجب إدخال خيارين على الأقل.");return}
   if((qType==="multiple_choice"||qType==="true_false")&&clean.filter(x=>x.is_correct).length!==1){setError("يجب تحديد إجابة صحيحة واحدة فقط.");return}
   if(qType==="true_false"){setQChoices(clean)}
   setQSaving(true);
   const payload={bank_id:qBank,question_text:qText.trim(),question_type:qType,difficulty:qDifficulty,explanation:qExplanation.trim()||null,points:Number(qPoints)||1};
   let questionId=questionEditing?.id;
   const r=questionEditing?await supabase.from("questions").update(payload).eq("id",questionEditing.id):await supabase.from("questions").insert({...payload,status:"draft",ai_generated:false}).select("id").single();
   if(r.error){setError(r.error.message);setQSaving(false);return}
   if(!questionId)questionId=(r.data as any).id;
   if(questionEditing){const d=await supabase.from("question_choices").delete().eq("question_id",questionId);if(d.error){setError(d.error.message);setQSaving(false);return}}
   if(clean.length){const cr=await supabase.from("question_choices").insert(clean.map(x=>({question_id:questionId,choice_text:x.choice_text,is_correct:x.is_correct,choice_order:x.choice_order})));if(cr.error){setError(cr.error.message);setQSaving(false);return}}
   setQSaving(false);setQuestionOpen(false);await loadQuestionData();setMessage(questionEditing?"تم تحديث السؤال.":"تمت إضافة السؤال بحالة مسودة، وهو جاهز للمراجعة والاعتماد.");
 };
 const approveQuestion=async(q:QuestionRow)=>{const r=await supabase.from("questions").update({status:"approved",approved_by:(await supabase.auth.getUser()).data.user?.id||null,approved_at:new Date().toISOString()}).eq("id",q.id);if(r.error){setError(r.error.message);return}await loadQuestionData();setMessage("تم اعتماد السؤال وإتاحته للاستخدام في الاختبارات.")};
 const rejectQuestion=async(q:QuestionRow)=>{const r=await supabase.from("questions").update({status:"rejected",approved_by:null,approved_at:null}).eq("id",q.id);if(r.error){setError(r.error.message);return}await loadQuestionData();setMessage("تم إرجاع السؤال للمراجعة.")};
 const deleteQuestion=async(id:string)=>{if(!confirm("حذف السؤال وخياراته؟"))return;const r=await supabase.from("questions").delete().eq("id",id);if(r.error){setError(r.error.message);return}await loadQuestionData();setMessage("تم حذف السؤال.")};
 const openExamAdd=()=>{setExamEditing(null);setExamTitle("");setExamDescription("");setExamInstructions("");setExamDuration("30");setExamPassScore("60");setExamMaxAttempts("1");setExamShuffleQ(true);setExamShuffleC(true);setExamStart("");setExamEnd("");setExamBank("");setExamQuestionIds(questions.filter(q=>q.status==="approved").slice(0,10).map(q=>q.id));setError("");setExamOpen(true)};
 const openExamEdit=async(ex:any)=>{setExamEditing(ex);setExamTitle(ex.title);setExamDescription(ex.description||"");setExamInstructions(ex.instructions||"");setExamDuration(String(ex.duration_minutes));setExamPassScore(String(ex.pass_score));setExamMaxAttempts(String(ex.max_attempts));setExamShuffleQ(!!ex.shuffle_questions);setExamShuffleC(!!ex.shuffle_choices);setExamStart(ex.starts_at?new Date(ex.starts_at).toISOString().slice(0,16):"");setExamEnd(ex.ends_at?new Date(ex.ends_at).toISOString().slice(0,16):"");const {data}=await supabase.from("exam_questions").select("question_id").eq("exam_id",ex.id);setExamQuestionIds((data||[]).map((x:any)=>x.question_id));setExamBank("");setError("");setExamOpen(true)};
 const saveExam=async()=>{setError("");setMessage("");if(!examTitle.trim()){setError("اسم الاختبار مطلوب.");return}if(!examQuestionIds.length){setError("اختر سؤالًا معتمدًا واحدًا على الأقل.");return}const payload={title:examTitle.trim(),description:examDescription.trim()||null,instructions:examInstructions.trim()||null,duration_minutes:Math.max(1,Number(examDuration)||30),total_questions:examQuestionIds.length,pass_score:Math.min(100,Math.max(0,Number(examPassScore)||60)),shuffle_questions:examShuffleQ,shuffle_choices:examShuffleC,max_attempts:Math.max(1,Number(examMaxAttempts)||1),starts_at:examStart?new Date(examStart).toISOString():null,ends_at:examEnd?new Date(examEnd).toISOString():null};setExamSaving(true);let examId=examEditing?.id;const r=examEditing?await supabase.from("exams").update(payload).eq("id",examId):await supabase.from("exams").insert({...payload,status:"draft",created_by:(await supabase.auth.getUser()).data.user?.id||null}).select("id").single();if(r.error){setError(r.error.message);setExamSaving(false);return}if(!examId)examId=(r.data as any).id;const d=await supabase.from("exam_questions").delete().eq("exam_id",examId);if(d.error){setError(d.error.message);setExamSaving(false);return}const rows=examQuestionIds.map((id,i)=>({exam_id:examId,question_id:id,display_order:i+1}));const iq=await supabase.from("exam_questions").insert(rows);if(iq.error){setError(iq.error.message);setExamSaving(false);return}setExamSaving(false);setExamOpen(false);await loadQuestionData();setMessage(examEditing?"تم تحديث إعدادات الاختبار.":"تم إنشاء الاختبار كمسودة بنجاح.");};
 const toggleExamPublish=async(ex:any)=>{setError("");setMessage("");if(ex.status!=="published"){const {data:links,error:linkError}=await supabase.from("exam_questions").select("question_id").eq("exam_id",ex.id);if(linkError){setError(linkError.message);return}if(!links?.length){setError("لا يمكن نشر الاختبار قبل إضافة سؤال معتمد واحد على الأقل.");return}const ids=links.map((x:any)=>x.question_id);const {data:approved,error:qError}=await supabase.from("questions").select("id").in("id",ids).eq("status","approved");if(qError){setError(qError.message);return}if((approved?.length||0)!==ids.length){setError("بعض أسئلة الاختبار غير معتمدة. عدّل الاختبار واستبدلها بأسئلة معتمدة.");return}const {error}=await supabase.from("exams").update({status:"published",starts_at:null,ends_at:null}).eq("id",ex.id);if(error){setError(error.message);return}await loadQuestionData();setMessage("تم نشر الاختبار وإتاحته للمتدربين الآن.");}else{const {error}=await supabase.from("exams").update({status:"draft"}).eq("id",ex.id);if(error){setError(error.message);return}await loadQuestionData();setMessage("تم إرجاع الاختبار إلى المسودة.");}};
 const deleteExam=async(id:string)=>{if(!confirm("حذف الاختبار؟"))return;const r=await supabase.from("exams").delete().eq("id",id);if(r.error){setError(r.error.message);return}await loadQuestionData();setMessage("تم حذف الاختبار.");};
 const loadResults=async()=>{setResultsLoading(true);setError("");let q=supabase.from("attempts").select("id,exam_id,trainee_id,attempt_number,status,score,percentage,passed,submitted_at,started_at,created_at,exams(title,pass_score),trainees(full_name,civil_id)").order("submitted_at",{ascending:false});if(resultExam)q=q.eq("exam_id",resultExam);const {data,error}=await q;if(error){setError(error.message);setResultsLoading(false);return}const ids=(data||[]).map((r:any)=>r.id);let totals:any={};if(ids.length){const {data:aq,error:aqError}=await supabase.from("attempt_questions").select("attempt_id,points").in("attempt_id",ids);if(aqError){setError(aqError.message);setResultsLoading(false);return}(aq||[]).forEach((x:any)=>{totals[x.attempt_id]=(totals[x.attempt_id]||0)+Number(x.points||0)})}setResults((data||[]).map((r:any)=>({...r,total:totals[r.id]||0})));setResultsLoading(false)};
 const exportResultsExcel=()=>{const rows=results.map((r:any)=>({"اسم المتدرب":r.trainees?.full_name||"","السجل المدني":r.trainees?.civil_id||"","الاختبار":r.exams?.title||"","رقم المحاولة":r.attempt_number||1,"الدرجة":r.score??0,"الدرجة الكلية":r.total??"", "النسبة":r.percentage??0,"درجة النجاح":r.exams?.pass_score??"","التقدير":r.percentage==null?"غير مكتمل":r.percentage>=90?"ممتاز":r.percentage>=80?"جيد جدًا":r.percentage>=70?"جيد":r.percentage>=60?"مقبول":"ضعيف","الحالة":r.status==="submitted"?"تم التسليم":r.status==="expired"?"انتهى الوقت":"قيد التنفيذ","تاريخ التسليم":r.submitted_at?new Date(r.submitted_at).toLocaleString("ar-SA"):""}));const ws=XLSX.utils.json_to_sheet(rows);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"نتائج الاختبارات");XLSX.writeFile(wb,"نتائج_المتدربين.xlsx")};
 const bankNameOf=(id:string|null)=>banks.find(b=>b.id===id)?.name||"بدون بنك";
 const normalizeHeader=(v:unknown)=>String(v??"").trim().toLowerCase().replace(/[\s_\-–—:؛;\/\\()[\]{}]/g,"");
 const pickValue=(row:Record<string,unknown>,candidates:string[])=>{const keys=Object.keys(row);const wanted=candidates.map(normalizeHeader);const key=keys.find(k=>wanted.includes(normalizeHeader(k)));return key?String(row[key]??"").trim():""};
 const importExcel=async(file:File)=>{setError("");setMessage("");setImportSummary(null);setImporting(true);try{const data=await file.arrayBuffer();const wb=XLSX.read(data,{type:"array"});const ws=wb.Sheets[wb.SheetNames[0]];if(!ws)throw new Error("لم يتم العثور على ورقة بيانات في الملف.");const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(ws,{defval:""});if(!rows.length)throw new Error("ملف Excel لا يحتوي على سجلات.");const payloads:any[]=[];const errors:string[]=[];rows.forEach((row,i)=>{let civil=pickValue(row,["السجل المدني","رقم السجل المدني","السجل","civil id","civil_id","national id","national_id"]);let name=pickValue(row,["الاسم الرباعي","اسم المتدرب","الاسم الكامل","الاسم","full name","full_name"]);const n1=pickValue(row,["الاسم الأول","الاسم الاول","first name"]);const n2=pickValue(row,["اسم الأب","اسم الاب","father name"]);const n3=pickValue(row,["اسم الجد","grandfather name"]);const n4=pickValue(row,["اسم العائلة","اسم العائله","اسم الجد الثاني","family name","last name"]);if(!name&&[n1,n2,n3,n4].some(Boolean))name=[n1,n2,n3,n4].filter(Boolean).join(" ");civil=civil.replace(/\D/g,"");if(!/^\d{10}$/.test(civil))errors.push(`الصف ${i+2}: السجل المدني يجب أن يكون 10 أرقام.`);else if(!name)errors.push(`الصف ${i+2}: اسم المتدرب غير موجود.`);else payloads.push({civil_id:civil,full_name:name,mobile:pickValue(row,["الجوال","رقم الجوال","الهاتف","mobile","phone"])||null,organization:pickValue(row,["الجهة","المؤسسة","organization"])||null,department:pickValue(row,["الإدارة","القسم","department"])||null,course_name:pickValue(row,["الدورة","اسم الدورة","البرنامج","course","course name"])||null});});if(!payloads.length)throw new Error(errors[0]||"لم توجد سجلات صالحة للاستيراد.");let ok=0;for(let i=0;i<payloads.length;i+=500){const batch=payloads.slice(i,i+500);const {error}=await supabase.from("trainees").upsert(batch,{onConflict:"civil_id"});if(error)throw new Error(error.message);ok+=batch.length;}await loadTrainees();setImportSummary({ok,failed:errors.length,errors:errors.slice(0,8)});setMessage(`تم استيراد ${ok} متدرب، مع تجاهل ${errors.length} صف غير صالح.`);if(fileRef.current)fileRef.current.value="";}catch(e){setError(e instanceof Error?e.message:"تعذر استيراد ملف Excel.");}finally{setImporting(false)}};
 const downloadExcelTemplate=()=>{const rows=[{"الاسم الرباعي":"محمد أحمد علي الغامدي","السجل المدني":"1234567890","رقم الجوال":"0500000000","الجهة":"مؤسسة الرحمة","الإدارة":"التدريب","الدورة":"الدورة التدريبية"}];const ws=XLSX.utils.json_to_sheet(rows);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"المتدربون");XLSX.writeFile(wb,"نموذج_استيراد_المتدربين.xlsx")};
 const verifyCivil=async()=>{setVerified(null);setError("");if(!/^\d{10}$/.test(civil)){setError("أدخل رقم سجل مدني مكونًا من 10 أرقام.");return}const {data,error}=await supabase.from("trainees").select("full_name,active").eq("civil_id",civil).maybeSingle();if(error){setError(error.message);return}if(!data){setVerified("not_found");return}setVerified(data.active?"active":"inactive")};
 const openAdd=()=>{setEditing(null);setForm(emptyForm);setError("");setOpen(true)},openEdit=(t:Trainee)=>{setEditing(t);setForm({civil_id:t.civil_id,full_name:t.full_name,mobile:t.mobile||""});setError("");setOpen(true)};
 const filtered=trainees.filter(t=>(t.full_name+" "+t.civil_id).includes(search.trim()));
 const selectedVisible=filtered.filter(t=>selectedTrainees.has(t.id));
 const allSelected=filtered.length>0&&selectedVisible.length===filtered.length;
 useEffect(()=>{
   if(selectAllRef.current)selectAllRef.current.indeterminate=selectedVisible.length>0&&!allSelected;
 },[selectedVisible.length,allSelected,tab]);

 if(loading)return <main className="authScreen"><div className="authBox"><h2>منصة اختبار المتدربين</h2><p>جاري الاتصال بقاعدة البيانات...</p></div></main>;
 if(!session)return <main className="authScreen" dir="rtl"><div className="authBox"><div className="shield">أ</div><h1>منصة اختبار المتدربين</h1><p>الأمن العام · دخول مدير النظام</p><label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com"/></label><label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••"/></label>{authError&&<div className="error">{authError}</div>}<button className="primary full" onClick={login} disabled={authLoading}>{authLoading?"جاري الدخول...":"دخول"}</button><small>يجب أن يكون الحساب موجودًا في Supabase Auth ومضافًا إلى ملف مدير النظام.</small></div></main>;
 const nav=[["overview","نظرة عامة","⌂"],["trainees","المتدربون","♙"],["questions","بنك الأسئلة","▤"],["exams","الاختبارات","✓"],["results","النتائج والتقارير","▥"]] as const;
 return <main dir="rtl"><header className="top"><div className="brand"><div className="shield">أ</div><div><h1>منصة اختبار المتدربين</h1><span>الأمن العام</span></div></div><div className="user">مدير النظام <button className="logout" onClick={logout}>خروج</button></div></header><div className="shell"><aside><div className="sideTitle">لوحة التحكم</div>{nav.map(([id,label,icon])=><button key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}><i>{icon}</i>{label}</button>)}<a className="attendanceLink" href="/admin/attendance"><span aria-hidden="true">▦</span> التحضير اليومي</a><a href="/admin/research" style={{display:"block",padding:"12px 14px",marginTop:8,borderRadius:10,background:"#eef8f5",color:"#087f69",fontWeight:800,textDecoration:"none"}}>▣ إدارة الأبحاث العلمية</a><div className="sideBottom"><small>نظام اختبار المتدربين</small><strong>الإصدار 1.0</strong></div></aside><section className="content">{error&&<div className="error pageError">{error}</div>}{message&&<div className="success">{message}</div>}
 {tab==="overview"&&<><div className="welcome"><div><p>مرحبًا بك في لوحة إدارة الاختبارات</p><h2>منصة اختبار المتدربين – الأمن العام</h2><span>إدارة المتدربين والاختبارات والنتائج من مكان واحد.</span></div><button onClick={()=>setTab("exams")} className="primary">+ إنشاء اختبار</button></div><div className="cards">{[["المتدربون",String(trainees.length),"👥"],["بنوك الأسئلة",String(banks.length),"▤"],["الاختبارات المنشورة","0","✓"],["محاولات الاختبار","0","◷"]].map(c=><div className="card" key={c[0]}><div className="icon">{c[2]}</div><div><small>{c[0]}</small><strong>{c[1]}</strong></div></div>)}</div><div className="grid2"><div className="panel"><div className="panelHead"><h3>التحقق من السجل المدني</h3><span>قاعدة البيانات</span></div><p>تحقق من رقم السجل المدني من بيانات المتدربين المسجلة في Supabase.</p><div className="verify"><input inputMode="numeric" maxLength={10} value={civil} onChange={e=>{setCivil(e.target.value.replace(/\D/g,""));setVerified(null)}} placeholder="أدخل رقم السجل المدني"/><button onClick={verifyCivil}>تحقق</button></div>{verified==="active"&&<div className="success">✓ المتدرب موجود وحسابه نشط.</div>}{verified==="inactive"&&<div className="hint">المتدرب موجود لكن حسابه غير نشط.</div>}{verified==="not_found"&&<div className="hint">لا يوجد متدرب بهذا السجل المدني.</div>}</div><div className="panel"><div className="panelHead"><h3>حالة الاتصال</h3><span>Supabase</span></div><ul><li>إدارة المتدربين مرتبطة بقاعدة البيانات</li><li>القراءة والإضافة والتعديل والحذف عبر RLS</li><li>التحقق بالسجل المدني يتم من قاعدة البيانات</li><li>دخول المدير عبر Supabase Auth</li></ul></div></div></>}
 {tab==="trainees"&&<div><div className="sectionHead"><div><h2>إدارة المتدربين</h2><p className="sectionHint">إضافة فردية أو استيراد الاسم والسجل المدني وبيانات المتدربين من Excel.</p></div><div className="headActions"><button className="secondary" onClick={downloadExcelTemplate}>تحميل نموذج Excel</button><button className="secondary" onClick={()=>fileRef.current?.click()} disabled={importing||removingTrainees}>{importing?"جاري الاستيراد...":"استيراد Excel"}</button><button className="primary" onClick={openAdd} disabled={removingTrainees}>+ إضافة متدرب</button><input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{display:"none"}} onChange={e=>{const f=e.target.files?.[0];if(f)importExcel(f)}}/></div></div><div className="panel"><div className="importHelp">يمكن أن يحتوي الملف على الأعمدة: <b>الاسم الرباعي</b> و<b>السجل المدني</b>، ويمكن إضافة الجوال والجهة والإدارة والدورة. السجل المدني هو مفتاح المطابقة، لذلك تحديث الملف لا ينشئ سجلات مكررة.</div>{importSummary&&<div className="importSummary"><b>نتيجة الاستيراد:</b> {importSummary.ok} سجل تم إدخاله/تحديثه، و{importSummary.failed} صف غير صالح.{importSummary.errors.length>0&&<details><summary>عرض الأخطاء</summary><ul>{importSummary.errors.map((x,i)=><li key={i}>{x}</li>)}</ul></details>}</div>}<div className="tableHead"><b>المتدربون ({filtered.length})</b><input value={search} disabled={removingTrainees} onChange={e=>{setSearch(e.target.value);setSelectedTrainees(new Set());}} placeholder="بحث بالاسم أو السجل المدني"/></div>
 <div className="traineeBulkActions">
   <label><input ref={selectAllRef} type="checkbox" checked={allSelected} disabled={!filtered.length||removingTrainees}
     onChange={e=>setSelectedTrainees(new Set(e.target.checked?filtered.map(t=>t.id):[]))}/>
     {search.trim()?"تحديد جميع نتائج البحث":"تحديد جميع المتدربين"}
   </label>
   <button type="button" className="danger" disabled={!selectedVisible.length||removingTrainees||importing}
     onClick={()=>removeTrainees(selectedVisible.map(t=>t.id))}>
     {removingTrainees?"جارٍ معالجة الحذف…":`حذف المحددين (${selectedVisible.length})`}
   </button>
 </div>{filtered.length===0?<div className="empty">لا توجد بيانات مطابقة.</div>:<div className="trainees">{filtered.map(t=><div className="rowItem" key={t.id}><label className="traineeSelection">
   <input type="checkbox" checked={selectedTrainees.has(t.id)} disabled={removingTrainees}
     onChange={e=>{
       const checked=e.target.checked;
       setSelectedTrainees(previous=>{
         const next=new Set(previous);
         if(checked)next.add(t.id);
         else next.delete(t.id);
         return next;
       });
     }}/>
   <span><b>{t.full_name}</b><small>{t.civil_id} · {t.mobile||"بدون جوال"}</small></span>
 </label><div className="rowActions"><em>{t.active?"نشط":"غير نشط"}</em><button onClick={()=>toggleActive(t)} disabled={removingTrainees}>{t.active?"تعطيل":"تفعيل"}</button><button onClick={()=>openEdit(t)} disabled={removingTrainees}>تعديل</button><button className="danger" disabled={removingTrainees||importing} onClick={()=>removeTrainees([t.id])}>حذف</button></div></div>)}</div>}</div></div>}
 {tab==="questions"&&<div>
 <div className="sectionHead"><div><h2>بنك الأسئلة وإدارة الأسئلة</h2><p className="sectionHint">إدارة البنوك والأسئلة والخيارات ومراجعة الأسئلة قبل اعتمادها للاختبارات.</p></div><div className="headActions"><button className="secondary" onClick={openBankAdd}>+ بنك أسئلة</button><button type="button" className="secondary" onClick={openAIGenerator}>✦ توليد عبر Google Gemini</button><button className="primary" onClick={resetQuestion} disabled={!banks.length}>+ إضافة سؤال</button></div></div>
 <div className="questionGrid">
  <div className="panel"><div className="panelHead"><h3>بنوك الأسئلة</h3><span>{banks.length} بنك</span></div>{banks.length===0?<div className="empty">لا توجد بنوك أسئلة. أنشئ أول بنك للبدء.</div>:<div className="bankList">{banks.map(b=><div className={qBank===b.id?"bankItem selected":"bankItem"} key={b.id} onClick={()=>setQBank(b.id)}><div><b>{b.name}</b><small>{b.description||"بدون وصف"} · {questions.filter(q=>q.bank_id===b.id).length} سؤال</small></div><div className="rowActions"><button onClick={e=>{e.stopPropagation();openBankEdit(b)}}>تعديل</button><button className="danger" onClick={e=>{e.stopPropagation();deleteBank(b.id)}}>حذف</button></div></div>)}</div>}</div>
  <div className="panel"><div className="panelHead"><h3>الأسئلة</h3><span>{questions.length} سؤال</span></div>{questions.length===0?<div className="empty">لا توجد أسئلة حاليًا.</div>:<div className="questionList">{questions.map(q=><div className="questionItem" key={q.id}><div className="qTop"><b>{q.question_text}</b><div className="badges"><em className={q.status==="approved"?"approved":q.status==="rejected"?"rejected":"draft"}>{q.status==="approved"?"معتمد":q.status==="rejected"?"مرفوض":"مسودة"}</em><em>{bankNameOf(q.bank_id)}</em><em>{q.difficulty==="easy"?"سهل":q.difficulty==="hard"?"صعب":"متوسط"}</em></div></div><small>{q.question_type==="true_false"?"صح / خطأ":"اختيار من متعدد"} · {q.points} درجة · {q.question_choices.length} خيارات</small><div className="rowActions"><button onClick={()=>openQuestionEdit(q)}>تعديل</button>{q.status!=="approved"&&<button onClick={()=>approveQuestion(q)}>اعتماد</button>}{q.status==="approved"&&<button onClick={()=>rejectQuestion(q)}>إرجاع للمراجعة</button>}<button className="danger" onClick={()=>deleteQuestion(q.id)}>حذف</button></div></div>)}</div>}</div>
 </div></div>}{tab==="exams"&&<div><div className="sectionHead"><div><h2>إدارة الاختبارات</h2><p className="sectionHint">إنشاء الاختبار، اختيار الأسئلة المعتمدة، ضبط الوقت والنجاح والعشوائية، ثم حفظه أو نشره.</p></div><button className="primary" onClick={openExamAdd}>+ إنشاء اختبار</button></div><div className="panel"><div className="panelHead"><h3>الاختبارات</h3><span>{exams.length} اختبار</span></div>{exams.length===0?<div className="empty">لا توجد اختبارات. أنشئ أول اختبار للبدء.</div>:<div className="examList">{exams.map(ex=><div className="examItem" key={ex.id}><div><b>{ex.title}</b><small>{ex.total_questions} سؤال · {ex.duration_minutes} دقيقة · النجاح {ex.pass_score}% · {ex.max_attempts} محاولة</small><small>{ex.starts_at?("يبدأ: "+new Date(ex.starts_at).toLocaleString("ar-SA")):"بدون وقت بدء"} {ex.ends_at?(" · ينتهي: "+new Date(ex.ends_at).toLocaleString("ar-SA")):""}</small></div><div className="rowActions"><em className={ex.status==="published"?"approved":"draft"}>{ex.status==="published"?"منشور":"مسودة"}</em><button onClick={()=>openExamEdit(ex)}>تعديل</button><button onClick={()=>toggleExamPublish(ex)}>{ex.status==="published"?"إلغاء النشر":"نشر"}</button><button className="danger" onClick={()=>deleteExam(ex.id)}>حذف</button></div></div>)}</div>}</div></div>}{tab==="results"&&<div><div className="sectionHead"><div><h2>النتائج والتقارير</h2><p className="sectionHint">رصد درجات المتدربين وتقديراتهم وتصدير النتائج إلى Excel.</p></div><div className="headActions"><select value={resultExam} onChange={e=>{setResultExam(e.target.value);setTimeout(loadResults,0)}}><option value="">كل الاختبارات</option>{exams.map(ex=><option key={ex.id} value={ex.id}>{ex.title}</option>)}</select><button className="secondary" onClick={exportResultsExcel} disabled={!results.length}>تصدير Excel</button><button className="primary" onClick={loadResults}>تحديث النتائج</button></div></div><div className="panel">{resultsLoading?<div className="empty">جاري تحميل النتائج...</div>:results.length===0?<div className="empty">لا توجد نتائج مكتملة حتى الآن.</div>:<div className="resultsTable"><table><thead><tr><th>اسم المتدرب</th><th>السجل المدني</th><th>الاختبار</th><th>الدرجة</th><th>النسبة</th><th>التقدير</th><th>الحالة</th><th>التسليم</th></tr></thead><tbody>{results.map((r:any)=>{const pct=Number(r.percentage??0);const grade=r.percentage==null?"غير مكتمل":pct>=90?"ممتاز":pct>=80?"جيد جدًا":pct>=70?"جيد":pct>=60?"مقبول":"ضعيف";return <tr key={r.id}><td>{r.trainees?.full_name||""}</td><td>{r.trainees?.civil_id||""}</td><td>{r.exams?.title||""}</td><td>{r.score??0}</td><td>{r.percentage??0}%</td><td>{grade}</td><td>{r.status==="submitted"?"تم التسليم":r.status==="expired"?"انتهى الوقت":"قيد التنفيذ"}</td><td>{r.submitted_at?new Date(r.submitted_at).toLocaleString("ar-SA"):"-"}</td></tr>})}</tbody></table></div>}</div></div>}</section></div>
 {examOpen&&<div className="modal"><div className="modalBox questionModal"><button className="close" onClick={()=>setExamOpen(false)}>×</button><h2>{examEditing?"تعديل الاختبار":"إنشاء اختبار جديد"}</h2><p className="sectionHint">اختر الأسئلة المعتمدة فقط، ثم اضبط إعدادات الاختبار قبل الحفظ.</p><label>اسم الاختبار<input value={examTitle} onChange={e=>setExamTitle(e.target.value)} placeholder="مثال: اختبار أساسيات الحاسب"/></label><label>الوصف<textarea value={examDescription} onChange={e=>setExamDescription(e.target.value)} placeholder="وصف مختصر للاختبار"/></label><label>تعليمات المتدرب<textarea value={examInstructions} onChange={e=>setExamInstructions(e.target.value)} placeholder="اقرأ جميع الأسئلة واختر الإجابة الصحيحة..."/></label><div className="row"><label>مدة الاختبار بالدقائق<input type="number" min="1" value={examDuration} onChange={e=>setExamDuration(e.target.value)}/></label><label>درجة النجاح %<input type="number" min="0" max="100" value={examPassScore} onChange={e=>setExamPassScore(e.target.value)}/></label></div><div className="row"><label>عدد المحاولات<input type="number" min="1" value={examMaxAttempts} onChange={e=>setExamMaxAttempts(e.target.value)}/></label><label>تصفية حسب البنك<select value={examBank} onChange={e=>{setExamBank(e.target.value);if(e.target.value)setExamQuestionIds(questions.filter(q=>q.status==="approved"&&q.bank_id===e.target.value).map(q=>q.id))}}><option value="">كل البنوك</option>{banks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label></div><div className="row"><label>وقت البدء<input type="datetime-local" value={examStart} onChange={e=>setExamStart(e.target.value)}/></label><label>وقت الانتهاء<input type="datetime-local" value={examEnd} onChange={e=>setExamEnd(e.target.value)}/></label></div><div className="checks"><label><input type="checkbox" checked={examShuffleQ} onChange={e=>setExamShuffleQ(e.target.checked)}/> ترتيب الأسئلة عشوائيًا</label><label><input type="checkbox" checked={examShuffleC} onChange={e=>setExamShuffleC(e.target.checked)}/> ترتيب الإجابات عشوائيًا</label></div><div className="choiceHeader"><b>اختيار الأسئلة المعتمدة ({examQuestionIds.length})</b><button className="secondary" type="button" onClick={()=>{const pool=questions.filter(q=>q.status==="approved"&&(!examBank||q.bank_id===examBank));setExamQuestionIds(pool.map(q=>q.id))}}>تحديد كل الأسئلة</button></div><div className="examQuestions">{questions.filter(q=>q.status==="approved"&&(!examBank||q.bank_id===examBank)).map(q=><label key={q.id} className="examQuestionCheck"><input type="checkbox" checked={examQuestionIds.includes(q.id)} onChange={e=>setExamQuestionIds(e.target.checked?[...examQuestionIds,q.id]:examQuestionIds.filter(id=>id!==q.id))}/><span>{q.question_text}<small>{bankNameOf(q.bank_id)} · {q.difficulty==="easy"?"سهل":q.difficulty==="hard"?"صعب":"متوسط"}</small></span></label>)}{questions.filter(q=>q.status==="approved"&&(!examBank||q.bank_id===examBank)).length===0&&<div className="empty">لا توجد أسئلة معتمدة متاحة. اعتمد أسئلة من بنك الأسئلة أولًا.</div>}</div><button className="primary full" onClick={saveExam} disabled={examSaving}>{examSaving?"جاري حفظ الاختبار...":examEditing?"حفظ تعديلات الاختبار":"إنشاء الاختبار"}</button></div></div>} {aiOpen&&<div className="modal"><div className="modalBox"><button className="close" onClick={()=>setAiOpen(false)}>×</button><h2>توليد الأسئلة عبر Google Gemini</h2><p className="sectionHint">يُنشئ Gemini أسئلة عربية وفق الموضوع والصعوبة المحددين. تُحفظ الأسئلة كمسودات للمراجعة والاعتماد قبل استخدامها في الاختبارات.</p><label>موضوع الأسئلة<input value={aiTopic} onChange={e=>setAiTopic(e.target.value)} placeholder="مثال: تطبيقات الذكاء الاصطناعي في التعليم"/></label><label>بنك الأسئلة<select value={aiBank} onChange={e=>setAiBank(e.target.value)}>{banks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>عدد الأسئلة<select value={aiCount} onChange={e=>setAiCount(e.target.value)}>{[1,5,10,15,20].map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>نوع الأسئلة<select value={aiType} onChange={e=>setAiType(e.target.value)}><option value="multiple_choice">اختيار من متعدد</option><option value="true_false">صح / خطأ</option></select></label><label>مستوى الصعوبة<select value={aiDifficulty} onChange={e=>setAiDifficulty(e.target.value)}><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label><button className="primary full" onClick={generateAIQuestions} disabled={aiGenerating}>{aiGenerating?"جاري توليد الأسئلة...":"توليد الأسئلة عبر Gemini"}</button></div></div>} {open&&<div className="modal"><div className="modalBox"><button className="close" onClick={()=>setOpen(false)}>×</button><h2>{editing?"تعديل متدرب":"إضافة متدرب"}</h2><label>السجل المدني<input inputMode="numeric" maxLength={10} value={form.civil_id} onChange={e=>setForm({...form,civil_id:e.target.value.replace(/\D/g,"")})} placeholder="10 أرقام"/></label><label>اسم المتدرب<input value={form.full_name} onChange={e=>setForm({...form,full_name:e.target.value})} placeholder="الاسم الكامل"/></label><label>رقم الجوال<input inputMode="tel" value={form.mobile} onChange={e=>setForm({...form,mobile:e.target.value})} placeholder="اختياري"/></label><button className="primary full" onClick={saveTrainee} disabled={saving}>{saving?"جاري الحفظ...":editing?"حفظ التعديلات":"حفظ المتدرب"}</button></div></div>}</main>
}
function Section({title,action,children}:{title:string;action?:string;children:React.ReactNode}){return <div><div className="sectionHead"><h2>{title}</h2>{action&&<button className="primary">{action}</button>}</div><div className="panel">{children}</div></div>}
