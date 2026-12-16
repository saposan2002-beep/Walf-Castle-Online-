import React from 'react';
import { Mic, Moon, Scale, ShieldCheck, Sun, Users, Vote } from 'lucide-react';

export function RulesGuide() {
  const chapters = [
    {
      num: '01',
      title: 'أنماط اللعب: هاتف واحد أو عبر الإنترنت',
      icon: <Users className="w-5 h-5 text-amber-400" />,
      points: [
        'النمط المحلي (Offline): يتجمع الأصدقاء في مكان واحد حول هاتف واحد. يحصل كل لاعب على دوره السري عبر شاشة خصوصية، ثم يُمرر الهاتف لبقية المشاركين ليلاً للحفاظ على سرية الأدوار.',
        'النمط الشبكي (Online): ينشئ مالك الغرفة غرفة برمز دعوة، يتحكم بإعدادات الأدوار وقرار البدء، وتتم المزامنة اللحظية مع فصل تام للمعلومات السرية عن بقية الأجهزة.',
      ],
    },
    {
      num: '02',
      title: 'دورة المباراة: التحضير، الليل، النهار، التصويت',
      icon: <Moon className="w-5 h-5 text-indigo-300" />,
      points: [
        'التحضير: يُوزع النظام الأدوار سرياً دون تداخل حسب عدد اللاعبين وإعدادات الغرفة.',
        'الليل: تُنفذ القدرات السرية بترتيب عادل (كيوبيد، الحماية، البصيرة، هجوم الذئاب، ترياق الساحرة، والقتلة المستقلون) دون كشف أي إجراء لبقية اللاعبين.',
        'النهار والتصويت: تُعلن نتائج الليل، يناقش الأحياء الأحداث، ثم يصوتون لإقصاء المشتبه به مع احتساب صوت العمدة المضاعف ومعالجة حالات التعادل.',
      ],
    },
    {
      num: '03',
      title: 'الصوت، الموت، وشروط الفوز',
      icon: <Mic className="w-5 h-5 text-emerald-400" />,
      points: [
        'قواعد الصوت عبر الإنترنت: القنوات الصوتية مفتوحة في الانتظار والنهار للأحياء والنتائج، وتُقيّد تلقائياً أثناء الليل وللمغادرين.',
        'الإجراءات المعلقة: لا يُعلن الفوز قبل تنفيذ القدرات المرتبطة بالموت مثل رصاصة الصياد الأخيرة أو ميثاق العاشقين.',
        'العدالة الكاملة: لا يملك أي لاعب تنفيذ دور لاعب آخر، ولا يؤدي انقطاع الاتصال المؤقت إلى إفساد المباراة.',
      ],
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="pb-6 space-y-2">
        <h1 className="text-3xl sm:text-4xl font-display fantasy-gold-text">
          قواعد ومبادئ اللعب في Wolf Castle
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          نظام متوازن يضمن سرية الهويات، ترتيب حل القدرات المتعارضة، وعدالة المنافسة بين جميع الفرق.
        </p>
      </div>
      <div className="fantasy-divider" />

      <div className="space-y-5">
        {chapters.map((ch) => (
          <section
            key={ch.num}
            className="p-6 rounded-2xl fantasy-panel space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg fantasy-inset flex items-center justify-center shrink-0">
                {ch.icon}
              </div>
              <div>
                <div className="text-xs font-mono-num text-amber-400">{ch.num}.</div>
                <h2 className="text-xl font-display text-[#F1EDE4]">{ch.title}</h2>
              </div>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
              {ch.points.map((pt, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="text-amber-400 mt-1">•</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl fantasy-panel space-y-2">
          <Sun className="w-5 h-5 text-amber-400" />
          <h3 className="text-lg font-display text-[#F1EDE4]">فوز القرويين</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            عند إقصاء جميع الذئاب والقتلة المستقلين وبقاء قروي واحد على الأقل حياً.
          </p>
        </div>
        <div className="p-5 rounded-2xl fantasy-panel space-y-2">
          <Vote className="w-5 h-5 text-rose-400" />
          <h3 className="text-lg font-display text-[#F1EDE4]">فوز الذئاب</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            عند تساوي أو تفوق عدد الذئاب مع الأحياء مع زوال القتلة المستقلين.
          </p>
        </div>
        <div className="p-5 rounded-2xl fantasy-panel space-y-2">
          <Scale className="w-5 h-5 text-indigo-300" />
          <h3 className="text-lg font-display text-[#F1EDE4]">فوز المستقلين</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            المهرج والدباغ بالتصويت ضدهما، والقاتل أو الحارق أو الذئب الأبيض بالبقاء وحدهم، والعاشقان بالنجاة معاً.
          </p>
        </div>
      </div>

      <div className="p-5 rounded-2xl fantasy-inset flex items-center gap-3 text-xs text-slate-400">
        <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
        <span>
          تُطبق جميع قواعد السرية وترتيب حل القدرات تلقائياً من المحرك لضمان تجربة نزيهة وخالية من التضارب.
        </span>
      </div>
    </div>
  );
}
