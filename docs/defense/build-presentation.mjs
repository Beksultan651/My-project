import fs from 'node:fs/promises';
import { Presentation, PresentationFile } from 'file:///C:/Program%20Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';

const slides = [
 ['qarjy.', 'Қаржылық сауаттылық және жеке қаржыны басқару', 'Дипломдық жобаны қорғау'],
 ['Жобаның өзектілігі', 'Жеке қаржыны түсіну күнделікті шешімдерге көмектеседі', 'Кіріс пен шығысты көру\nЖинақты жоспарлау\nҚаржылық ұғымдарды тәжірибемен бекіту'],
 ['Жобаның мақсаты', 'Оқу мен жеке қаржы есебін бір қосымшада біріктіру', 'Қаржылық қозғалысты тіркеу\nЖинақ мақсатына қадам жасау\nСабақ пен тест арқылы білімді тексеру'],
 ['Кім қолданады?', 'Қолданушы өз дерегін басқарады', 'Пайдаланушы: шот, операция, мақсат және сабақ\nӘкімші: сабақ, тапсырма және оқу барысы\nҚаржылық бақылауға белсенді келісім қажет'],
 ['Жеке қаржы есебі', 'Шот балансы операциялар арқылы есептеледі', 'Бастапқы баланс + кіріс − шығыс\nСанаттар айлық құрылымды көрсетеді\nМақсатқа толықтыру таңдалған шотпен байланысады'],
 ['Оқу бағдарламасы', '5 бағытта 33 сабақ және 33 тест', 'Қаржылық сауаттылық және инвестиция негіздері\nҚаржылық ағылшын, frontend және backend\nҮш тілде мәтін және прогресс'],
 ['Виртуалды нарық', 'Шартты ақшамен сатып алу мен сатуды үйрену', 'KASE каталогының шағын офлайн іріктемесі\nБағалар оқу моделінен есептеледі\nНақты сауда және брокерге қосылу жоқ'],
 ['Қолданба архитектурасы', 'Браузер сұрауы сервер арқылы дерекқорға жетеді', 'React интерфейсі\nNext.js API және TypeScript\nPrisma және PostgreSQL / Neon'],
 ['Дерекқор және ақша', 'Ақша дерекқорда бүтін тиынмен сақталады', '100 теңге = 10 000 тиын\nКестелер пайдаланушы бойынша байланысады\nҚаржылық өзгерістер транзакцияда сақталады'],
 ['Қауіпсіздік', 'Пайдаланушы деректеріне қолжетімділік шектеледі', 'Құпиясөз scrypt хэшімен сақталады\nСессия серверде тексеріледі\nӘкімшінің бақылауына келісім қажет'],
 ['Тексеру нәтижелері', 'Дерекқор байланыстары тексерілді', '33 сабақ және 33 тест жүктелді\n34 сыртқы кілт, жетім жазба 0\nUnit тесттері: 47/47 өтті'],
 ['Шектеулер және даму', 'Келесі қадам — толық көрсетілімді қайта тексеру', 'KASE бағалары модельдік және нақты баға емес\nИнтернетсіз жұмысқа жергілікті PostgreSQL қажет\nАударма және қолжетімділікті жақсарту жоспарланған'],
];
const p=Presentation.create({slideSize:{width:1280,height:720}});
function add(slide,text,x,y,w,h,size,color,bold=false){const s=slide.shapes.add({geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{style:'solid',fill:'none',width:0}});s.text=text;s.text.style={fontFamily:'Arial',fontSize:size,color,bold};return s;}
for(let i=0;i<slides.length;i++) {const slide=p.slides.add(); slide.background.fill=i===0?'#123A30':'#F7F8F4'; const [title,sub,body]=slides[i]; const dark=i===0; add(slide,title,72,70,1100,92,dark?'46pt':'30pt',dark?'#FFFFFF':'#123A30',true); add(slide,sub,72,180,1080,110,'22pt',dark?'#C9E6CE':'#376454'); add(slide,body,90,315,1080,270,'21pt',dark?'#FFFFFF':'#273E35'); if(i>0)add(slide,`qarjy.  ${String(i+1).padStart(2,'0')}`,75,665,350,30,'11pt','#647B6D'); }
await fs.mkdir('docs/defense/presentation-preview',{recursive:true});
for(let i=0;i<p.slides.items.length;i++){const b=await p.export({slide:p.slides.items[i],format:'png',scale:0.6}); await fs.writeFile(`docs/defense/presentation-preview/slide-${i+1}.png`,new Uint8Array(await b.arrayBuffer()));}
await (await PresentationFile.exportPptx(p)).save('docs/defense/qarjy-defense.pptx');
