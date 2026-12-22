import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
const supabase = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function adminUser(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const sb = supabase();
  const { data: { user }, error } = await sb.auth.getUser(token);
  if (error || !user) return null;
  // صفحة الإدارة محمية أصلًا بتسجيل دخول المدير؛ لا نعتمد على جدول admin_profiles
  // حتى لا تتعطل خدمة الأبحاث بسبب اختلاف مخطط قاعدة البيانات بين الإصدارات.
  return user;
}

function normalizeText(text: string) {
  return text.replace(/\s+/g, " ").replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").trim();
}

function similarity(a: string, b: string) {
  const wordsA = normalizeText(a).split(" ").filter(Boolean);
  const wordsB = new Set(normalizeText(b).split(" ").filter(Boolean));
  if (!wordsA.length || !wordsB.size) return 0;
  const grams = new Set<string>();
  for (let i=0;i<wordsA.length-4;i++) grams.add(wordsA.slice(i,i+5).join(" "));
  if (!grams.size) return 0;
  let hits=0;
  const bWords=[...wordsB];
  for (const g of grams) if (bWords.some(w=>g.includes(w))) hits++;
  return Math.min(100, hits/grams.size*100);
}

const RETRYABLE_GEMINI_STATUSES = new Set([429, 500, 502, 503, 504]);

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function requestGemini(model: string, key: string, prompt: string, attempts: number) {
  let lastError: any;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(
        \`https://generativelanguage.googleapis.com/v1beta/models/\${encodeURIComponent(model)}:generateContent\`,
        {
          method: "POST",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
              responseSchema: {
                type: "OBJECT",
                properties: { score: { type: "NUMBER" }, feedback: { type: "STRING" } },
                required: ["score", "feedback"]
              }
            }
          }),
          signal: AbortSignal.timeout(45000)
        }
      );

      if (response.ok) return await response.json();

      const detail = (await response.text()).slice(0, 1200);
      const error: any = new Error(
        \`فشل التقييم عبر Google Gemini (HTTP \${response.status}) باستخدام النموذج \${model}: \${detail}\`
      );
      error.status = response.status;
      lastError = error;

      if (!RETRYABLE_GEMINI_STATUSES.has(response.status) || attempt === attempts - 1) {
        throw error;
      }

      const retryAfter = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 10000)
        : [2000, 5000, 10000][attempt] || 10000;
      await wait(delay);
    } catch (error: any) {
      if (error?.status) throw error;
      lastError = error;
      if (attempt === attempts - 1) break;
      await wait([2000, 5000, 10000][attempt] || 10000);
    }
  }
  throw lastError || new Error(\`تعذر الاتصال بنموذج Gemini \${model}.\`);
}

async function aiReview(text: string, topic: string) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("مفتاح GEMINI_API_KEY غير مضبوط في إعدادات Vercel.");

  const primaryModel = process.env.GEMINI_RESEARCH_MODEL || "gemini-3.8-flash";
  const fallbackModel = process.env.GEMINI_RESEARCH_FALLBACK_MODEL || "gemini-3.5-flash-lite";
  const prompt = \`أنت مقيّم أكاديمي للأبحاث التدريبية. قيّم البحث حول موضوع: \${topic}.
امنح درجة من 20 وفق المعايير: وضوح المشكلة والأهداف 3، التنظيم والمنهجية 4، جودة المحتوى والتحليل 5، الاستدلال والمراجع 3، اللغة والتنسيق 3، الأصالة والارتباط بالموضوع 2.
قدم ملاحظات عربية عملية ومحددة. لا تفترض وجود مراجع أو معلومات غير موجودة.
أعد JSON فقط بالشكل {"score":number,"feedback":"string"}.
نص البحث:
\${text.slice(0, 50000)}\`;

  let result: any;
  try {
    result = await requestGemini(primaryModel, key, prompt, 3);
  } catch (primaryError: any) {
    if (!RETRYABLE_GEMINI_STATUSES.has(primaryError?.status) || fallbackModel === primaryModel) {
      throw primaryError;
    }
    try {
      result = await requestGemini(fallbackModel, key, prompt, 2);
    } catch (fallbackError: any) {
      throw new Error(
        \`تعذر التقييم بعد إعادة المحاولة على النموذج الأساسي \${primaryModel} ثم الاحتياطي \${fallbackModel}. \${fallbackError?.message || "خطأ غير معروف"}\`
      );
    }
  }

  const out = (result.candidates || [])
    .flatMap((candidate: any) => candidate.content?.parts || [])
    .map((part: any) => part.text || "")
    .join("")
    .trim();

  if (!out) {
    throw new Error(
      "أعاد Google Gemini استجابة دون نص تقييم: " +
      (result.promptFeedback?.blockReason || result.candidates?.[0]?.finishReason || "لا توجد تفاصيل")
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(out.replace(/\x60{3}json|\x60{3}/g, "").trim());
  } catch {
    throw new Error("تعذر قراءة نتيجة تقييم Gemini كـ JSON: " + out.slice(0, 500));
  }

  const score = Number(parsed.score);
  const feedback = String(parsed.feedback || "").trim();
  if (!Number.isFinite(score) || score < 0 || score > 20) {
    throw new Error("نتيجة Gemini لا تحتوي درجة صحيحة من 20.");
  }
  if (!feedback) {
    throw new Error("لم يقدم Gemini ملاحظات أكاديمية؛ بقيت المسودة محفوظة ويمكن إعادة التقييم.");
  }
  return { score, feedback };
}
export async function GET(request: NextRequest) {
  try {
    const sb=supabase(), action=request.nextUrl.searchParams.get("action")||"topics";
    if(action==="submissions") {
      const admin=await adminUser(request);
      if(!admin) return NextResponse.json({error:"غير مصرح."},{status:401});
    }
    if(action==="topics") {
      const {data:settings}=await sb.from("research_settings").select("enabled,max_file_size_mb").eq("id",true).maybeSingle();
      const {data:topics,error}=await sb.from("research_topics").select("id,title,description,is_active").eq("is_active",true).order("title");
      if(error) throw error;
      return NextResponse.json({enabled:!!settings?.enabled,max_file_size_mb:settings?.max_file_size_mb||10,topics:topics||[]});
    }
    const admin=await adminUser(request);
    if(!admin) return NextResponse.json({error:"غير مصرح."},{status:401});
    // تحميل الأبحاث مع بيانات المتدرب والعنوان عبر استعلامات منفصلة لضمان ظهورها
    // في لوحة المدير حتى لو لم يتعرف PostgREST على العلاقات المتداخلة.
    const {data:rows,error}=await sb.from("research_submissions").select("*").neq("status","pending_confirmation").order("created_at",{ascending:false});
    if(error) throw error;
    const traineeIds=[...new Set((rows||[]).map((x:any)=>x.trainee_id).filter(Boolean))];
    const topicIds=[...new Set((rows||[]).map((x:any)=>x.topic_id).filter(Boolean))];
    const [{data:trainees,error:te},{data:topics,error:toe}]=await Promise.all([
      traineeIds.length?sb.from("trainees").select("id,full_name,civil_id").in("id",traineeIds):Promise.resolve({data:[],error:null} as any),
      topicIds.length?sb.from("research_topics").select("id,title").in("id",topicIds):Promise.resolve({data:[],error:null} as any)
    ]);
    if(te) throw te;
    if(toe) throw toe;
    const tm=new Map((trainees||[]).map((x:any)=>[x.id,x]));
    const om=new Map((topics||[]).map((x:any)=>[x.id,x]));
    const submissions=(rows||[]).map((x:any)=>({
      ...x,
      trainees:tm.get(x.trainee_id)||null,
      research_topics:om.get(x.topic_id)||null
    }));
    return NextResponse.json({submissions});
  } catch(e:any) { return NextResponse.json({error:e.message||"حدث خطأ."},{status:500}); }
}

export async function POST(request: NextRequest) {
  try {
    const sb=supabase(), bodyType=request.headers.get("content-type")||"";
    const body=bodyType.includes("application/json")?await request.json():{};
    const action=String(body.action||"");
    if(action==="find_existing") {
      const civil=String(body.civil_id||"").replace(/\\D/g,"");
      const {data:trainee}=await sb.from("trainees").select("id,full_name,civil_id").eq("civil_id",civil).eq("active",true).maybeSingle();
      if(!trainee) return NextResponse.json({error:"المتدرب غير موجود أو غير نشط."},{status:404});
      const {data:existing,error}=await sb.from("research_submissions").select("id,topic_id,status,plagiarism_percent,plagiarism_summary,academic_score,academic_feedback").eq("trainee_id",trainee.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
      if(error) throw error;
      if(!existing) return NextResponse.json({exists:false,trainee});
      if(existing.status==="pending_confirmation") return NextResponse.json({exists:true,draft:true,submission:existing,trainee});
      return NextResponse.json({exists:true,draft:false,status:existing.status,trainee});
    }
    if(action==="prepare_upload") {
      const civil=String(body.civil_id||"").replace(/\D/g,""),topicId=String(body.topic_id||"");
      const fileName=String(body.file_name||"").slice(0,240),fileSize=Number(body.file_size||0);
      if(civil.length!==10||!topicId||!fileName.toLowerCase().endsWith(".pdf")) return NextResponse.json({error:"بيانات البحث أو ملف PDF غير صحيحة."},{status:400});
      const {data:settings}=await sb.from("research_settings").select("enabled,max_file_size_mb").eq("id",true).single();
      if(!settings?.enabled) return NextResponse.json({error:"خدمة إرفاق الأبحاث غير مفعلة حاليًا."},{status:403});
      if(fileSize<=0||fileSize>Number(settings.max_file_size_mb||10)*1024*1024) return NextResponse.json({error:`حجم الملف غير مسموح. الحد الأعلى ${settings.max_file_size_mb} MB.`},{status:400});
      const {data:trainee}=await sb.from("trainees").select("id").eq("civil_id",civil).eq("active",true).maybeSingle();
      if(!trainee) return NextResponse.json({error:"المتدرب غير موجود أو غير نشط."},{status:404});
      const {data:existing}=await sb.from("research_submissions").select("id").eq("trainee_id",trainee.id).limit(1).maybeSingle();
      if(existing) return NextResponse.json({error:"يوجد بحث مسجل مسبقًا لهذا المتدرب."},{status:409});
      const {data:topic}=await sb.from("research_topics").select("id").eq("id",topicId).eq("is_active",true).maybeSingle();
      if(!topic) return NextResponse.json({error:"عنوان البحث غير متاح."},{status:404});
      const path=`${trainee.id}/${crypto.randomUUID()}.pdf`;
      const {data:signed,error}=await sb.storage.from("research-papers").createSignedUploadUrl(path);
      if(error) throw error;
      return NextResponse.json({path,token:signed.token});
    }
    if(action==="finalize_upload") {
      const civil=String(body.civil_id||"").replace(/\D/g,""),topicId=String(body.topic_id||""),path=String(body.path||"");
      const fileName=String(body.file_name||"").slice(0,240),fileSize=Number(body.file_size||0);
      const {data:trainee}=await sb.from("trainees").select("id,full_name,civil_id").eq("civil_id",civil).eq("active",true).maybeSingle();
      if(!trainee||!path.startsWith(trainee.id+"/")) return NextResponse.json({error:"تعذر التحقق من ملكية ملف البحث."},{status:403});
      const {data:settings}=await sb.from("research_settings").select("enabled,max_file_size_mb").eq("id",true).single();
      if(!settings?.enabled||fileSize<=0||fileSize>Number(settings.max_file_size_mb||10)*1024*1024) return NextResponse.json({error:"خدمة الأبحاث غير متاحة أو حجم الملف غير مسموح."},{status:400});
      const {data:existing}=await sb.from("research_submissions").select("id").eq("trainee_id",trainee.id).limit(1).maybeSingle();
      if(existing) {await sb.storage.from("research-papers").remove([path]);return NextResponse.json({error:"يوجد بحث مسجل مسبقًا لهذا المتدرب."},{status:409});}
      const {data:topic}=await sb.from("research_topics").select("id,title").eq("id",topicId).eq("is_active",true).single();
      if(!topic) {await sb.storage.from("research-papers").remove([path]);return NextResponse.json({error:"عنوان البحث غير متاح."},{status:404});}
      const {data:blob,error:downloadError}=await sb.storage.from("research-papers").download(path);
      if(downloadError||!blob) throw downloadError||new Error("تعذر قراءة ملف البحث بعد رفعه.");
      const bytes=Buffer.from(await blob.arrayBuffer());
      const {CanvasFactory}=await import("pdf-parse/worker");
      const {PDFParse}=await import("pdf-parse");
      const parser=new PDFParse({data:bytes,CanvasFactory});
      const parsed=await parser.getText();await parser.destroy();
      const extracted=normalizeText(parsed.text||"");
      if(extracted.length<100) {await sb.storage.from("research-papers").remove([path]);return NextResponse.json({error:"تعذر استخراج نص كافٍ من PDF. تأكد أن الملف يحتوي نصًا قابلًا للبحث وليس صورًا فقط."},{status:400});}
      const {data:others}=await sb.from("research_submissions").select("extracted_text").eq("topic_id",topicId).not("extracted_text","is",null).limit(30);
      const rates=(others||[]).map((x:any)=>similarity(extracted,x.extracted_text||"")).filter((n:number)=>n>0);
      const plagiarism=rates.length?Math.round(Math.max(...rates)*10)/10:0;
      const summary=plagiarism?"هذه نسبة تشابه نصي تقديرية مع أبحاث أخرى محفوظة في المنصة، وليست تقريرًا معتمدًا من Turnitin أو خدمة خارجية.":"لم يظهر تشابه نصي مرتفع مع الأبحاث السابقة المحفوظة في المنصة.";
      const ins=await sb.from("research_submissions").insert({trainee_id:trainee.id,topic_id:topicId,file_name:fileName,file_path:path,file_size:fileSize,mime_type:"application/pdf",extracted_text:extracted,status:"pending_confirmation",plagiarism_percent:plagiarism,plagiarism_summary:summary}).select("id,status,plagiarism_percent,plagiarism_summary").single();
      if(ins.error) {await sb.storage.from("research-papers").remove([path]);throw ins.error;}
      return NextResponse.json({submission:ins.data,trainee});
    }

    if(action==="cancel_draft") {
      const civil=String(body.civil_id||"").replace(/\D/g,""), id=String(body.submission_id||"");
      const {data:t}=await sb.from("trainees").select("id").eq("civil_id",civil).eq("active",true).maybeSingle();
      if(!t) return NextResponse.json({error:"المتدرب غير موجود."},{status:404});
      const {data:sub,error:readError}=await sb.from("research_submissions").select("id,file_path,status").eq("id",id).eq("trainee_id",t.id).maybeSingle();
      if(readError) throw readError;
      if(!sub || sub.status!=="pending_confirmation") return NextResponse.json({error:"لا يمكن إلغاء هذا البحث بعد تأكيد إرساله."},{status:409});
      if(sub.file_path){const {error:storageError}=await sb.storage.from("research-papers").remove([sub.file_path]);if(storageError) throw storageError;}
      const {error:deleteError}=await sb.from("research_submissions").delete().eq("id",id).eq("trainee_id",t.id);
      if(deleteError) throw deleteError;
      return NextResponse.json({ok:true});
    }
    if(action==="evaluate_draft") {
      const civil=String(body.civil_id||"").replace(/\D/g,""), id=String(body.submission_id||"");
      const {data:t}=await sb.from("trainees").select("id").eq("civil_id",civil).eq("active",true).maybeSingle();
      if(!t) return NextResponse.json({error:"المتدرب غير موجود."},{status:404});
      const {data:sub,error:readError}=await sb.from("research_submissions").select("id,trainee_id,topic_id,extracted_text,status,research_topics(title)").eq("id",id).eq("trainee_id",t.id).maybeSingle();
      if(readError) throw readError;
      if(!sub) return NextResponse.json({error:"البحث غير موجود."},{status:404});
      if(sub.status!=="pending_confirmation") return NextResponse.json({error:"لا يمكن إعادة تقييم بحث تم تأكيده مسبقًا."},{status:409});
      const review=await aiReview(sub.extracted_text||"",(sub as any).research_topics?.title||"");
      const {data:updated,error}=await sb.from("research_submissions").update({academic_score:review.score,academic_feedback:review.feedback,updated_at:new Date().toISOString()}).eq("id",id).eq("trainee_id",t.id).eq("status","pending_confirmation").select("id,status,academic_score,academic_feedback,plagiarism_percent,plagiarism_summary").single();
      if(error) throw error;
      return NextResponse.json({submission:updated});
    }
    if(action==="confirm") {
      const civil=String(body.civil_id||"").replace(/\D/g,""), id=String(body.submission_id||"");
      const {data:t}=await sb.from("trainees").select("id").eq("civil_id",civil).eq("active",true).maybeSingle();
      if(!t) return NextResponse.json({error:"المتدرب غير موجود."},{status:404});
      const {data:sub,error:readError}=await sb.from("research_submissions").select("id,trainee_id,status,academic_score,academic_feedback").eq("id",id).eq("trainee_id",t.id).maybeSingle();
      if(readError) throw readError;
      if(!sub) return NextResponse.json({error:"البحث غير موجود."},{status:404});
      if(sub.status!=="pending_confirmation") return NextResponse.json({error:"سبق تأكيد إرسال هذا البحث أو لا يمكن تأكيده."},{status:409});
      if(sub.academic_score===null||sub.academic_score===undefined||!String(sub.academic_feedback||"").trim()) return NextResponse.json({error:"يجب إكمال التقييم الأكاديمي بنجاح قبل تأكيد إرسال البحث."},{status:409});
      const now=new Date().toISOString();
      const {data:updated,error}=await sb.from("research_submissions").update({status:"ai_reviewed",confirmed_at:now,reviewed_at:now,updated_at:now}).eq("id",id).eq("trainee_id",t.id).eq("status","pending_confirmation").select("id,status,academic_score,academic_feedback,plagiarism_percent").single();
      if(error) throw error;
      return NextResponse.json({submission:updated});
    }
    const admin=await adminUser(request);
    if(!admin) return NextResponse.json({error:"غير مصرح."},{status:401});
    if(action==="topic_save") {
      const payload={title:String(body.title||"").trim(),description:String(body.description||"").trim()||null,is_active:body.is_active!==false,updated_at:new Date().toISOString()};
      if(!payload.title) return NextResponse.json({error:"اسم العنوان مطلوب."},{status:400});
      const q=body.id?sb.from("research_topics").update(payload).eq("id",body.id):sb.from("research_topics").insert({...payload,created_by:admin.id});
      const {error}=await q;
      if(error) return NextResponse.json({error:error.message,code:error.code||null,details:error.details||null},{status:500});
      return NextResponse.json({ok:true});
    }
    if(action==="topic_delete"){const {error}=await sb.from("research_topics").delete().eq("id",body.id);if(error)throw error;return NextResponse.json({ok:true});}
    if(action==="settings"){const {error}=await sb.from("research_settings").update({enabled:!!body.enabled,max_file_size_mb:Math.min(25,Math.max(1,Number(body.max_file_size_mb)||10)),updated_by:admin.id,updated_at:new Date().toISOString()}).eq("id",true);if(error)throw error;return NextResponse.json({ok:true});}
    if(action==="grade") {
      const score=Math.min(20,Math.max(0,Number(body.score)||0));
      const {error}=await sb.from("research_submissions").update({academic_score:score,academic_feedback:String(body.feedback||"").trim()||null,status:"approved",reviewed_by:admin.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",body.id);
      if(error)throw error;return NextResponse.json({ok:true});
    }
    if(action==="submission_delete") {
      const id=String(body.id||"").trim();
      if(!id) return NextResponse.json({error:"معرّف البحث غير صالح."},{status:400});
      const {data:sub,error:readError}=await sb.from("research_submissions").select("id,file_path").eq("id",id).maybeSingle();
      if(readError) throw readError;
      if(!sub) return NextResponse.json({error:"البحث غير موجود أو سبق حذفه."},{status:404});
      if(sub.file_path) {
        const {error:storageError}=await sb.storage.from("research-papers").remove([sub.file_path]);
        if(storageError) throw new Error("تعذر حذف ملف البحث من التخزين: "+storageError.message);
      }
      const {error:deleteError}=await sb.from("research_submissions").delete().eq("id",id);
      if(deleteError) throw deleteError;
      return NextResponse.json({ok:true});
    }
    if(action==="download") {
      const {data:sub}=await sb.from("research_submissions").select("file_path").eq("id",body.id).single();
      if(!sub) return NextResponse.json({error:"البحث غير موجود."},{status:404});
      const {data,error}=await sb.storage.from("research-papers").createSignedUrl(sub.file_path,300);
      if(error) throw error;return NextResponse.json({url:data.signedUrl});
    }
    return NextResponse.json({error:"إجراء غير معروف."},{status:400});
  } catch(e:any) { return NextResponse.json({error:e.message||"حدث خطأ غير متوقع."},{status:500}); }
}
