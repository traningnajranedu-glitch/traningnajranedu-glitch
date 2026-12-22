import {NextRequest, NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";

type GeneratedQuestion={question:string;choices:string[];correct_index:number;explanation:string};

const RETRYABLE_STATUSES=new Set([429,500,502,503,504]);
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

async function requestGemini(model:string,key:string,prompt:string,attempts:number){
  let lastError:Error|undefined;
  for(let attempt=0;attempt<attempts;attempt++){
    try{
      const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        signal:AbortSignal.timeout(45000),
        body:JSON.stringify({
          contents:[{role:"user",parts:[{text:prompt}]}],
          generationConfig:{
            temperature:0.7,
            responseMimeType:"application/json",
            responseSchema:{
              type:"OBJECT",
              properties:{
                questions:{
                  type:"ARRAY",
                  items:{
                    type:"OBJECT",
                    properties:{
                      question:{type:"STRING"},
                      choices:{type:"ARRAY",items:{type:"STRING"}},
                      correct_index:{type:"INTEGER"},
                      explanation:{type:"STRING"}
                    },
                    required:["question","choices","correct_index","explanation"]
                  }
                }
              },
              required:["questions"]
            }
          }
        })
      });
      const raw=await response.text();
      let payload:any={};
      try{payload=raw?JSON.parse(raw):{}}catch{}
      if(!response.ok){
        const detail=payload?.error?.message||raw.slice(0,1000)||"لا توجد تفاصيل من Google Gemini.";
        const error:any=new Error(`فشل توليد الأسئلة عبر Google Gemini (HTTP ${response.status}) باستخدام النموذج ${model}: ${detail}`);
        error.status=response.status;
        throw error;
      }
      const output=(payload.candidates||[]).flatMap((candidate:any)=>candidate.content?.parts||[]).map((part:any)=>part.text||"").join("").trim();
      if(!output)throw new Error("لم يُرجع Google Gemini نص الأسئلة.");
      return JSON.parse(output.replace(/`{3}json|`{3}/g,"").trim());
    }catch(error:any){
      lastError=error;
      if(error?.status&&!RETRYABLE_STATUSES.has(error.status))throw error;
      if(attempt<attempts-1){
        const retryAfter=Number(error?.retryAfter||0);
        await wait(retryAfter>0?Math.min(retryAfter*1000,10000):[2000,5000,10000][attempt]||10000);
      }
    }
  }
  throw lastError||new Error(`تعذر الاتصال بنموذج Gemini ${model}.`);
}

async function generateWithGemini(prompt:string){
  const key=process.env.GEMINI_API_KEY;
  if(!key)throw new Error("مفتاح GEMINI_API_KEY غير مضبوط في إعدادات Vercel.");

  // ترتيب النماذج قابل للتخصيص من إعدادات Vercel دون تعديل الكود.
  const models=[
    process.env.GEMINI_QUESTIONS_MODEL||"gemini-3.8-flash",
    process.env.GEMINI_QUESTIONS_FALLBACK_MODEL||"gemini-3.5-flash-lite",
    process.env.GEMINI_QUESTIONS_TERTIARY_MODEL||"gemini-3.1-flash-lite"
  ].filter((model,index,all)=>!!model&&all.indexOf(model)===index);

  const failures:string[]=[];
  for(const model of models){
    try{
      return await requestGemini(model,key,prompt,2);
    }catch(error:any){
      failures.push(`${model}: ${error?.message||"خطأ غير معروف"}`);
      // أخطاء المفتاح أو الطلب أو الصلاحيات لن تُحل بتغيير النموذج.
      if(error?.status&&!RETRYABLE_STATUSES.has(error.status))throw error;
    }
  }
  throw new Error("تعذر التوليد عبر جميع نماذج Google Gemini بعد إعادة المحاولة. "+failures.join(" | "));
}

export async function POST(request:NextRequest){
  try{
    const auth=request.headers.get("authorization")||"";
    const token=auth.startsWith("Bearer ")?auth.slice(7):"";
    if(!token)return NextResponse.json({error:"غير مصرح."},{status:401});
    const supabase=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{global:{headers:{Authorization:"Bearer "+token}}});
    const {data:{user},error:userError}=await supabase.auth.getUser(token);
    if(userError||!user)return NextResponse.json({error:"جلسة الدخول غير صالحة."},{status:401});
    const {data:admin}=await supabase.from("admin_profiles").select("user_id,role").eq("user_id",user.id).maybeSingle();
    if(!admin)return NextResponse.json({error:"هذا الحساب ليس مدير نظام."},{status:403});

    const body=await request.json();
    const topic=String(body.topic||"").trim().slice(0,500);
    const count=Math.min(20,Math.max(1,Number(body.count)||5));
    const type=body.type==="true_false"?"true_false":"multiple_choice";
    const difficulty=["easy","medium","hard"].includes(body.difficulty)?body.difficulty:"medium";
    const bankId=String(body.bank_id||"");
    if(!topic||!bankId)return NextResponse.json({error:"الموضوع وبنك الأسئلة مطلوبان."},{status:400});
    const {data:bank,error:bankError}=await supabase.from("question_banks").select("id").eq("id",bankId).maybeSingle();
    if(bankError)throw bankError;
    if(!bank)return NextResponse.json({error:"بنك الأسئلة المحدد غير موجود."},{status:404});

    const prompt=`أنشئ ${count} سؤالًا باللغة العربية حول الموضوع التالي: ${topic}.
نوع السؤال: ${type==="true_false"?"صح أو خطأ":"اختيار من متعدد"}.
مستوى الصعوبة: ${difficulty==="easy"?"سهل":difficulty==="hard"?"صعب":"متوسط"}.
المتطلبات:
- أنشئ العدد المطلوب كاملًا دون تكرار أو إعادة صياغة السؤال نفسه.
- اجعل الأسئلة دقيقة وواضحة ومناسبة لاختبار تدريبي مهني، وتجنب المعلومات غير المؤكدة.
- ${type==="true_false"?'لكل سؤال خياران فقط وبالترتيب "صح" ثم "خطأ".':'لكل سؤال أربعة خيارات مختلفة، وإجابة صحيحة واحدة فقط.'}
- correct_index هو فهرس الإجابة الصحيحة بدءًا من الصفر.
- اكتب تفسيرًا عربيًا موجزًا يوضح سبب صحة الإجابة.
أعد كائن JSON فقط يحتوي على questions، وكل عنصر يحتوي question وchoices وcorrect_index وexplanation.`;

    const parsed=await generateWithGemini(prompt) as {questions?:GeneratedQuestion[]};
    if(!Array.isArray(parsed?.questions)||parsed.questions.length<count){
      throw new Error(`لم يُرجع Gemini العدد المطلوب من الأسئلة (${count}). لم يتم حفظ أي سؤال.`);
    }
    const prepared:GeneratedQuestion[]=[];
    for(const item of parsed.questions.slice(0,count)){
      const question=String(item?.question||"").trim();
      const choices=Array.isArray(item?.choices)?item.choices.map((x:any)=>String(x||"").trim()):[];
      const correctIndex=Number(item?.correct_index);
      const expectedChoices=type==="true_false"?2:4;
      if(!question||choices.length!==expectedChoices||choices.some(x=>!x)||!Number.isInteger(correctIndex)||correctIndex<0||correctIndex>=choices.length){
        throw new Error("أعاد Gemini سؤالًا أو خيارات غير مكتملة. لم يتم حفظ أي سؤال؛ أعد المحاولة.");
      }
      prepared.push({question,choices,correct_index:correctIndex,explanation:String(item.explanation||"").trim()});
    }

    let created=0;
    for(const item of prepared){
      const choices=item.choices.map((choice,index)=>({choice_text:choice,is_correct:index===item.correct_index,choice_order:index+1}));
      const {data:q,error:qError}=await supabase.from("questions").insert({
        bank_id:bankId,question_text:item.question,question_type:type,difficulty,
        explanation:item.explanation||null,points:1,status:"draft",ai_generated:true,ai_source:"Google Gemini"
      }).select("id").single();
      if(qError)throw qError;
      const {error:cError}=await supabase.from("question_choices").insert(choices.map(c=>({...c,question_id:q.id})));
      if(cError)throw cError;
      created++;
    }
    return NextResponse.json({created,provider:"Google Gemini"});
  }catch(error:any){
    return NextResponse.json({error:error?.message||"حدث خطأ غير متوقع."},{status:error?.status&&RETRYABLE_STATUSES.has(error.status)?503:500});
  }
}
