import type { AgentId, AppSettings, PaletteColors } from '../types/mobda3';

export const DEFAULT_SCRIPT_GUIDE = `أسلوب السكريبت — «عارف ليه؟» (ريلز شرح علمي بدون وش)

اللغة:
- عامية مصرية طبيعية بصيغة "انت": عضمك، لحمك، جسمك، إيدك.
- جمل قصيرة (٤–١٠ كلمات)، كل جملة فكرة واحدة، وكل جملة لازم تترسم (لو مش قادر تتخيل صورتها، غيّرها).
- الكلمات الإنجليزي اللي الناس بتقولها تفضل زي ما هي (كالسيوم، فولت، الإلكترونات).
- الأرقام في السكريبت تتكتب بالحروف عشان الصوت يقراها صح ("مية ألف فولت"، "تسعة وتسعين في المية").
- ممنوع الحشو ("النهارده هنتكلم عن…"، "في الفيديو ده…"). ابدأ بالجملة الصادمة على طول.
- المواضيع الطبية: معلومات عامة صحيحة، بلطف، من غير تخويف ولا لوم ولا نصايح علاج.

ترتيب الأجزاء (للفيديو الطويل ٦٠–١٢٠ ثانية):
1. الخطّاف: حقيقة ملموسة مدهشة فيها مفارقة. مثال: «الدكتور شاف الكسر اللي في عضمك، من غير ما يلمس جلدك.»
2. سؤال السلسلة + وعد: «عارف ليه؟ هشرحهولك في دقيقة.»
3. التشبيه الأساسي من الحياة اليومية: «السر كله في الضل… نور كشاف على إيدك في الضلمة…»
4. سلسلة الآلية: سبب ← نتيجة ← سبب، خطوة خطوة.
5. سؤال يشد كل ١٠–١٥ ثانية: «طب النور ده بييجي منين؟»، «طب لما توصل… بيحصل إيه؟»
6. أرقام ليها معنى ومقارنة: «تسعة وتسعين في المية حرارة… والأشعة واحد في المية بس.»
7. تصحيح فكرة غلط: «ناس كتير فاكرة إن… لأ…»
8. الخلاصة: «يعني من الآخر…»
9. المعلومة الغريبة: «والأغرب؟ …» (تاريخ أو تفصيلة إنسانية)
10. الختام: «وده كان… <سؤال السلسلة> <سؤال الفيديو>؟»

حسب المدة:
- ١٠–٢٠ ثانية: خطّاف + سؤال السلسلة + الإجابة في جملتين أو تلاتة بتشبيه واحد + جملة ختام قصيرة.
- ٢٠–٤٥ ثانية: خطّاف + سؤال + تشبيه + ٣–٤ خطوات من الآلية + رقم واحد + ختام.
- ٤٥ ثانية فأكتر: الترتيب الكامل.

مثال حقيقي (فيديو الأشعة، بداية):
الدكتور شاف الكسر اللي في عضمك، من غير ما يلمس جلدك.
عارف ليه؟ هشرحهولك في دقيقة.
السر كله في الضل.
نور كشاف على إيدك في الضلمة، إيدك بتوقف النور، فضلها يبان على الحيطة.
الأشعة نور برضه، بس مابيتشافش، وأقوى بكتير.
بيعدّي من لحمك بسهولة، لكن عضمك بيوقفه.
يعني صورة الأشعة دي… ضل عضمك.`;

export const DEFAULT_PALETTE: PaletteColors = {
  bg: '#0C1014',
  card: '#151C24',
  film: '#080B0E',
  el: '#25303D',
  tx: '#F4F7FA',
  tx2: '#94A3B8',
  a: '#F56A00',
  b: '#1B9DB5',
  o: '#EF4444',
  g: '#10B981',
  skin: '#E5A98A',
};

export const DEFAULT_SETTINGS: AppSettings = {
  agent: {
    mode: 'auto',
    model: '',
    timeoutMinutes: 15,
    customCommand: '',
    bridgeUrl: 'http://127.0.0.1:4199',
    useLocalBridge: false,
    manusCommand: '',
    freellmapiUrl: 'https://apifreellm.com/api/chat',
    customApiUrl: 'https://api.openai.com/v1',
    customApiPreset: 'custom',
  },
  transcription: {
    provider: 'auto',
    modelSize: 'small',
    computeType: 'int8',
  },
  higgsfield: {
    enabled: false,
    endpointUrl: 'https://higgsfield.ai/mcp',
  },
  voice: {
    provider: 'gemini',
    voiceName: 'Charon',
    stylePrompt: 'متحدث مصري واثق، واضح ومشوق، يشرح العلوم ببساطة وبسرعة ريلز جذابة',
  },
  style: {
    series: 'عارف ليه؟',
    category: 'علوم',
    wordsPerSecond: 2.35,
    guide: DEFAULT_SCRIPT_GUIDE,
  },
  look: {
    usePaletteFromReference: true,
    palette: DEFAULT_PALETTE,
    scale: '1.5',
    fps: '30',
  },
  approvals: {
    reference: true,
    script: false,
    voice: true,
    timing: true,
    storyboard: false,
    render: true,
  },
  youtube: {
    privacy: 'private',
    tags: 'علوم, عارف ليه, شرح مبسط, ريلز',
    shortsTag: true,
    aiDisclosure: true,
  },
};

export const VOICE_OPTIONS: Array<{
  id: AppSettings['voice']['voiceName'];
  label: string;
  desc: string;
}> = [
  { id: 'Charon', label: 'شارون (رجالي عميق وواضح)', desc: 'مناسب للشرح العلمي والحقائق السريعة' },
  { id: 'Puck', label: 'باك (شبابي نشيط)', desc: 'نبرة حيوية سريعة للريلز القصيرة' },
  { id: 'Kore', label: 'كوري (نسائي متزن)', desc: 'نطق واضح وهادئ للشروحات الطبية والعلمية' },
  { id: 'Fenrir', label: 'فنرير (حماسي قوي)', desc: 'ممتاز للخطّاف القوي والمفاجآت' },
  { id: 'Zephyr', label: 'زيفير (دافئ طبيعي)', desc: 'مريح للأذن في الفيديوهات الأطول' },
];

export const CUSTOM_API_PRESETS: Array<{
  id: AppSettings['agent']['customApiPreset'];
  label: string;
  url: string;
  defaultModel: string;
  envName: string;
}> = [
  {
    id: 'custom',
    label: 'مفتاحك الموحد (Your unified API key + OpenAI Base URL)',
    url: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    envName: 'UNIFIED_API_KEY',
  },
  {
    id: 'openai',
    label: 'OpenAI API',
    url: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    envName: 'OPENAI_API_KEY',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (بوابة شاملة)',
    url: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    envName: 'OPENROUTER_API_KEY',
  },
  {
    id: 'groq',
    label: 'Groq (سريع جداً)',
    url: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    envName: 'GROQ_API_KEY',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek API',
    url: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    envName: 'DEEPSEEK_API_KEY',
  },
  {
    id: 'together',
    label: 'Together AI',
    url: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    envName: 'TOGETHER_API_KEY',
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    url: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    envName: 'MISTRAL_API_KEY',
  },
];

export const AGENT_CARDS: Array<{
  id: AgentId;
  name: string;
  subtitle: string;
  badgeText: string;
  badgeBg: string;
  installUrl?: string;
  envHint?: string;
}> = [
  {
    id: 'aistudio',
    name: 'منصة AI Studio (المدمج)',
    subtitle: 'Google • Gemini Cloud — يعمل فوراً بدون تثبيت',
    badgeText: 'AI',
    badgeBg: 'linear-gradient(135deg, #F56A00, #1B9DB5)',
  },
  {
    id: 'manus',
    name: 'Manus Studio',
    subtitle: 'Manus • وكيل وأداة سطر أوامر مثل Claude Code',
    badgeText: 'MS',
    badgeBg: 'linear-gradient(135deg, #111827, #374151)',
    installUrl: 'https://manus.im/',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    subtitle: 'بوابة موحدة لكل النماذج العالمية والمجانية',
    badgeText: 'OR',
    badgeBg: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
    installUrl: 'https://openrouter.ai/keys',
    envHint: 'OPENROUTER_API_KEY',
  },
  {
    id: 'freellmapi',
    name: 'FreeLLMAPI',
    subtitle: 'FreeLLMAPI • نماذج مجانية عبر الـ API مباشرة',
    badgeText: 'FR',
    badgeBg: 'linear-gradient(135deg, #059669, #10B981)',
    installUrl: 'https://apifreellm.com/',
    envHint: 'FREELLMAPI_KEY',
  },
  {
    id: 'custom_api',
    name: 'API موحّد (بديل كامل)',
    subtitle: 'Your unified API key + OpenAI Base URL — يعمل بكل مهام الإيجنت',
    badgeText: 'API',
    badgeBg: 'linear-gradient(135deg, #0284C7, #0EA5E9)',
    envHint: 'UNIFIED_API_KEY',
  },
  {
    id: 'claude',
    name: 'Claude Code',
    subtitle: 'Anthropic • Claude Code CLI',
    badgeText: 'C',
    badgeBg: '#D97757',
    installUrl: 'https://docs.anthropic.com/en/docs/claude-code/setup',
  },
  {
    id: 'codex',
    name: 'Codex',
    subtitle: 'OpenAI • Codex CLI',
    badgeText: '>_',
    badgeBg: '#101820',
    installUrl: 'https://developers.openai.com/codex/cli',
  },
  {
    id: 'gemini_cli',
    name: 'Gemini CLI',
    subtitle: 'Google • Gemini CLI',
    badgeText: 'G',
    badgeBg: 'linear-gradient(135deg, #4285F4, #A142F4)',
    installUrl: 'https://github.com/google-gemini/gemini-cli',
  },
  {
    id: 'ollama',
    name: 'Ollama محلي',
    subtitle: 'نماذج محلية على جهازك بدون إنترنت',
    badgeText: 'OL',
    badgeBg: '#1E293B',
    installUrl: 'https://ollama.com/',
  },
  {
    id: 'custom',
    name: 'أمر مخصص (CLI)',
    subtitle: 'أي أداة ذكاء اصطناعي محلية بتقرأ من stdin',
    badgeText: 'CLI',
    badgeBg: '#0E90A4',
  },
];
